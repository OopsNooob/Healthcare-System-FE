import { OverviewCard } from "@repo/ui/components/data-display/overview-card";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import {
  ArrowLeftRight,
  Ban,
  Clock,
  Eye,
  Lock,
  LockOpen,
  MoreHorizontal,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Stethoscope,
  Users,
  Database,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@repo/ui/components/ui/button";
import { Badge } from "@repo/ui/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/ui/components/ui/table";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@repo/ui/components/ui/pagination";
import {
  ActionCard,
  type ActionCardItem,
} from "@repo/ui/components/ui/action-card";
import {
  AddAdminModal,
  type AdminAssignedRole,
} from "@/features/ai_management/components/add-admin-modal";
import { ProfileModal } from "@repo/ui/components/complex-modal/ProfileModal";
import { UserAvatar } from "@repo/ui/components/ui/user-avatar";
import {
  useUsers,
  useBanUser,
  useUnbanUser,
  useOperationalSummary,
} from "../hooks/useUserManagement";
import type { UserManagementUser } from "../services/user-management.service";
import {
  createAdmin,
  changeAdminRole,
} from "../services/admin-management.service";
import { localizeErrorMessage, showToast } from "@repo/ui/components/ui/toasts";
import { useViewProfile } from "@/features/shared/hooks/useProfile";
import { useReport } from "@/features/shared/hooks/useReport";
import type {
  ReportActor,
  ReportType,
} from "@repo/ui/components/complex-modal/ReportModal";
import { useAuthStore } from "@repo/ui/store/useAuthStore";
import { normalizeAdminRole } from "@repo/ui/types/auth";
import { useTranslation } from "react-i18next";
import { DoctorBookingSettingsModal } from "../components/doctor-booking-settings-modal";

type UserRole = "patient" | "doctor" | "admin";
type UserStatus = "active" | "banned";
type UserRecord = {
  id: string;
  name: string;
  avatarUrl?: string;
  email: string;
  location: string;
  joined: string;
  role: UserRole;
  status: UserStatus;
  isOnline?: boolean;
  specialty?: string;
  assigned_role?: AdminAssignedRole;
};

const ADMIN_ROLE_ORDER: AdminAssignedRole[] = [
  "super_admin",
  "user_admin",
  "ai_admin",
];

function formatJoinedDate(value: string, locale: string) {
  if (!value || value === "-") {
    return "-";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function mapUserToRecord(user: UserManagementUser): UserRecord {
  return {
    id: user.id,
    name: user.fullName,
    avatarUrl: user.avatarUrl,
    email: user.email,
    location: user.location,
    joined: user.joined,
    role: user.role,
    status: user.status,
    isOnline: user.isOnline,
    specialty: user.specialty,
    assigned_role: user.assigned_role,
  };
}

function mergeUsers(baseUsers: UserRecord[], localUsers: UserRecord[]) {
  const mergedUsers = new Map<string, UserRecord>();

  for (const user of baseUsers) {
    mergedUsers.set(user.id, user);
  }

  for (const user of localUsers) {
    mergedUsers.set(user.id, {
      ...(mergedUsers.get(user.id) ?? {}),
      ...user,
    });
  }

  return Array.from(mergedUsers.values()).sort((left, right) =>
    left.name.localeCompare(right.name),
  );
}

export function UserManagement() {
  const { t } = useTranslation();
  const dateLocale = t("common.dateLocale", "vi-VN");
  const { users: usersData, isLoading, error, refresh } = useUsers();
  const { submitBanUser, isLoading: isBanning, error: banError } = useBanUser();
  const {
    submitUnbanUser,
    isLoading: isUnbanning,
    error: unbanError,
  } = useUnbanUser();
  const { submitReport, error: submitReportError } = useReport();
  const [localUsers, setLocalUsers] = useState<UserRecord[]>([]);
  const [selectedRole, setSelectedRole] = useState<UserRole | "all">("patient");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [openActionUserId, setOpenActionUserId] = useState<string | null>(null);
  const [openActionRect, setOpenActionRect] = useState<DOMRect | null>(null);
  const [isAddAdminModalOpen, setIsAddAdminModalOpen] = useState(false);
  const [newAdminFullName, setNewAdminFullName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [newAdminRole, setNewAdminRole] =
    useState<AdminAssignedRole>("user_admin");
  const [addAdminError, setAddAdminError] = useState("");
  const [isCreatingAdmin, setIsCreatingAdmin] = useState(false);

  const [isProfileModalOpen, setProfileModalOpen] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const { data: profileData, error: profileError } = useViewProfile(
    selectedUserId,
    isProfileModalOpen,
  );

  const [lockModalUser, setLockModalUser] = useState<UserRecord | null>(null);
  const [lockReason, setLockReason] = useState("");
  const [operationalSummaryUser, setOperationalSummaryUser] = useState<UserRecord | null>(null);
  const [bookingSettingsDoctor, setBookingSettingsDoctor] = useState<UserRecord | null>(null);
  const {
    data: operationalDetails,
    isLoading: isOperationalLoading,
    error: operationalError,
  } = useOperationalSummary(
    operationalSummaryUser?.id ?? null,
    operationalSummaryUser?.role ?? null,
  );

  const getAdminRoleLabel = (role?: AdminAssignedRole) => {
    const resolved = role ?? "ai_admin";
    return t(`userManagement.roles.${resolved}`, resolved);
  };

  const baseUsers = useMemo(
    () => usersData.userList.map(mapUserToRecord),
    [usersData.userList],
  );

  const currentAdmin = useAuthStore((state) => state.user);
  const isSuperAdmin =
    normalizeAdminRole(currentAdmin?.adminRole) === "super_admin";

  const users = useMemo(() => {
    const allMerged = mergeUsers(baseUsers, localUsers);
    return isSuperAdmin
      ? allMerged
      : allMerged.filter((item) => item.role !== "admin");
  }, [baseUsers, isSuperAdmin, localUsers]);

  const selectedUser = users.find((user) => user.id === selectedUserId);

  const handleCloseProfileModal = () => {
    setProfileModalOpen(false);
    setSelectedUserId(null);
  };

  const closeActionMenu = () => {
    setOpenActionUserId(null);
    setOpenActionRect(null);
  };

  const handleToggleActionMenu = (
    event: React.MouseEvent<HTMLButtonElement>,
    userId: string,
  ) => {
    const nextIsOpen = openActionUserId !== userId;

    if (!nextIsOpen) {
      closeActionMenu();
      return;
    }

    setOpenActionUserId(userId);
    setOpenActionRect(event.currentTarget.getBoundingClientRect());
  };

  useEffect(() => {
    if (profileError) {
      showToast.error(profileError);
    }
  }, [profileError]);

  useEffect(() => {
    if (submitReportError) {
      showToast.error(submitReportError);
    }
  }, [submitReportError]);

  useEffect(() => {
    if (banError) {
      showToast.error(banError);
    }
  }, [banError]);

  useEffect(() => {
    if (unbanError) {
      showToast.error(unbanError);
    }
  }, [unbanError]);

  const handleSubmitProfileReport = async (payload: {
    target: ReportActor;
    reporter: ReportActor;
    reportType: ReportType;
    reason: string;
  }) => {
    const result = await submitReport({
      reportedUserId: payload.target.id,
      reportType: payload.reportType,
      reason: payload.reason,
    });

    if (result) {
      showToast.success(t("userManagement.toasts.reportSuccess", "Report submitted successfully"));
      await refresh();
    }
  };

  const pageSize = 8;

  useEffect(() => {
    const handleClickOutsideMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('[data-actions-root="true"]')) {
        closeActionMenu();
      }
    };

    document.addEventListener("mousedown", handleClickOutsideMenu);
    return () => {
      document.removeEventListener("mousedown", handleClickOutsideMenu);
    };
  }, []);

  const roleCounts = useMemo(
    () => ({
      patient: users.filter((item) => item.role === "patient").length,
      doctor: users.filter((item) => item.role === "doctor").length,
      admin: users.filter((item) => item.role === "admin").length,
    }),
    [users],
  );

  const filteredUsers = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return users.filter((item) => {
      const roleMatched = selectedRole === "all" || item.role === selectedRole;
      const queryMatched =
        normalizedQuery.length === 0 ||
        item.name.toLowerCase().includes(normalizedQuery) ||
        item.email.toLowerCase().includes(normalizedQuery) ||
        item.location.toLowerCase().includes(normalizedQuery);

      return roleMatched && queryMatched;
    });
  }, [searchQuery, selectedRole, users]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));

  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, currentPage]);

  const resetAddAdminForm = () => {
    setNewAdminFullName("");
    setNewAdminEmail("");
    setNewAdminPassword("");
    setNewAdminRole("user_admin");
    setAddAdminError("");
  };

  const handleOpenAddAdminModal = () => {
    setIsAddAdminModalOpen(true);
    setAddAdminError("");
  };

  const handleCloseAddAdminModal = () => {
    setIsAddAdminModalOpen(false);
    resetAddAdminForm();
  };

  const handleCreateAdmin = async () => {
    if (isCreatingAdmin) {
      return;
    }

    const fullName = newAdminFullName.trim();
    const email = newAdminEmail.trim().toLowerCase();

    if (!fullName || !email || !newAdminPassword) {
      setAddAdminError(
        t(
          "userManagement.addAdminModal.errors.required",
          "Please fill in all required fields.",
        ),
      );
      return;
    }

    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setAddAdminError(
        t(
          "userManagement.addAdminModal.errors.invalidEmail",
          "Please enter a valid email address.",
        ),
      );
      return;
    }

    if (newAdminPassword.length < 8) {
      setAddAdminError(
        t(
          "userManagement.addAdminModal.errors.passwordLength",
          "Temporary password must be at least 8 characters.",
        ),
      );
      return;
    }

    const hasDuplicatedEmail = users.some(
      (item) => item.email.toLowerCase() === email,
    );
    if (hasDuplicatedEmail) {
      setAddAdminError(
        t(
          "userManagement.addAdminModal.errors.duplicateEmail",
          "This email is already in use.",
        ),
      );
      return;
    }

    try {
      setIsCreatingAdmin(true);
      await createAdmin({
        fullName,
        email,
        password: newAdminPassword,
        assignedRole: newAdminRole,
        accountStatus: "active",
      });

      await refresh();
      setCurrentPage(1);
      setSelectedRole("admin");
      closeActionMenu();
      setIsAddAdminModalOpen(false);
      resetAddAdminForm();
      showToast.success(
        t("userManagement.toasts.adminCreated", "Admin account created."),
      );
    } catch (createError) {
      setAddAdminError(
        createError instanceof Error
          ? createError.message
          : t(
              "userManagement.addAdminModal.errors.createFailed",
              "Failed to create admin account.",
            ),
      );
    } finally {
      setIsCreatingAdmin(false);
    }
  };

  const summaryCards = [
    {
      title: t("userManagement.stats.totalUsers"),
      icon: <Users size={18} />,
      stats: usersData.totalUser,
      subText: t("userManagement.stats.allUsers"),
      iconClassName: "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400",
    },
    {
      title: t("userManagement.stats.activeDoctors"),
      icon: <Stethoscope size={18} />,
      stats: usersData.activeDoctors,
      subText: t("userManagement.stats.activeDoctorsSub"),
      iconClassName: "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400",
    },
    {
      title: t("userManagement.stats.pendingApp"),
      icon: <Clock size={18} />,
      stats: usersData.pendingVerifications,
      subText: t("userManagement.stats.needAttention"),
      iconClassName: "bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400",
    },
    {
      title: t("userManagement.stats.bannedUsers"),
      icon: <Ban size={18} />,
      stats: usersData.bannedUsers,
      subText: t("userManagement.stats.acrossPlatform"),
      iconClassName: "bg-red-50 text-red-500 dark:bg-red-900/30 dark:text-red-400",
    },
  ];

  const goToPage = (page: number) => {
    setCurrentPage(Math.min(Math.max(page, 1), totalPages));
    closeActionMenu();
  };

  const changeRole = (role: UserRole | "all") => {
    setSelectedRole(role);
    setCurrentPage(1);
    closeActionMenu();
  };

  const handleSearch = (value: string) => {
    setSearchQuery(value);
    setCurrentPage(1);
    closeActionMenu();
  };

  const isTogglingStatus = isBanning || isUnbanning;

  const handleToggleStatus = async (userId: string) => {
    const currentUser = users.find((item) => item.id === userId);
    closeActionMenu();

    if (!currentUser) {
      return;
    }

    const isBanningAction = currentUser.status === "active";

    if (isBanningAction) {
      setLockModalUser(currentUser);
      setLockReason("");
      return;
    }

    const result = await submitUnbanUser({
      id: userId,
    });

    if (result) {
      await refresh();
      showToast.success(t("userManagement.toasts.unlockedSuccess"));
    }
  };

  const handleConfirmLockUser = async () => {
    if (!lockModalUser || isBanning) return;
    if (!lockReason.trim()) {
      showToast.error(t("userManagement.toasts.reasonRequired"));
      return;
    }
    const result = await submitBanUser({
      id: lockModalUser.id,
      reason: lockReason.trim(),
    });
    if (result) {
      await refresh();
      showToast.success(t("userManagement.toasts.lockedSuccess"));
      setLockModalUser(null);
      setLockReason("");
    }
  };

  const handleAssignAdminRole = async (
    userId: string,
    nextRole: AdminAssignedRole,
  ) => {
    const currentUser = users.find((item) => item.id === userId);
    closeActionMenu();

    if (!currentUser || currentUser.role !== "admin") {
      return;
    }

    try {
      await changeAdminRole({
        id: userId,
        assignedRole: nextRole,
      });

      setLocalUsers((prevUsers) =>
        prevUsers.map((item) =>
          item.id === userId ? { ...item, assigned_role: nextRole } : item,
        ),
      );
      await refresh();
      setCurrentPage(1);
      showToast.success(
        t("userManagement.toasts.roleUpdated", {
          role: getAdminRoleLabel(nextRole),
        }),
      );
    } catch (createError) {
      showToast.error(
        createError instanceof Error
          ? createError.message
          : t("userManagement.toasts.roleUpdateFailed"),
      );
    }
  };

  const createActionList = (user: UserRecord): ActionCardItem[] => {
    const isSelf = currentAdmin?.id === user.id;

    const actions: ActionCardItem[] = [
      {
        id: `${user.id}-view-profile`,
        title: t("userManagement.actions.viewProfile"),
        icon: <Eye className="h-4 w-4" />,
        onHandle: () => {
          closeActionMenu();
          setSelectedUserId(user.id);
          setProfileModalOpen(true);
        },
      },
      {
        id: `${user.id}-operational-summary`,
        title: t("userManagement.actions.operationalSummary"),
        icon: <ShieldCheck className="h-4 w-4" />,
        iconColor: "text-blue-600",
        onHandle: () => {
          closeActionMenu();
          setOperationalSummaryUser(user);
        },
      },
    ];

    if (user.role === "doctor") {
      actions.push({
        id: `${user.id}-booking-settings`,
        title: t("userManagement.actions.bookingSettings"),
        icon: <SlidersHorizontal className="h-4 w-4" />,
        iconColor: "text-indigo-600",
        onHandle: () => {
          closeActionMenu();
          setBookingSettingsDoctor(user);
        },
      });
    }

    if (!isSelf) {
      actions.push({
        id: `${user.id}-lock-unlock`,
        title: user.status === "active" ? t("userManagement.actions.lockUser") : t("userManagement.actions.unlockUser"),
        icon:
          user.status === "active" ? (
            <Lock className="h-4 w-4" />
          ) : (
            <LockOpen className="h-4 w-4" />
          ),
        iconColor:
          user.status === "active" ? "text-red-700" : "text-emerald-700",
        onHandle: () => void handleToggleStatus(user.id),
        disabled: isTogglingStatus,
      });
    }

    if (!isSelf && user.role === "admin") {
      const currentRole = user.assigned_role ?? "user_admin";
      const roleActions: ActionCardItem[] = ADMIN_ROLE_ORDER.filter(
        (role) => role !== currentRole,
      ).map((role) => ({
        id: `${user.id}-assign-role-${role}`,
        title: t("userManagement.actions.assignRoleTo", {
          role: getAdminRoleLabel(role),
        }),
        icon: <ArrowLeftRight className="h-4 w-4" />,
        iconColor: "text-indigo-700",
        onHandle: () => handleAssignAdminRole(user.id, role),
      }));

      actions.splice(1, 0, ...roleActions);
    }

    return actions;
  };

  const roleTabs = [
    {
      key: "patient" as const,
      label: t("userManagement.tabs.patients"),
      count: roleCounts.patient,
    },
    {
      key: "doctor" as const,
      label: t("userManagement.tabs.doctors"),
      count: roleCounts.doctor,
    },
    ...(isSuperAdmin
      ? [
          {
            key: "admin" as const,
            label: t("userManagement.tabs.admin"),
            count: roleCounts.admin,
          },
        ]
      : []),
  ];

  const getAssignedRoleBadge = (role?: AdminAssignedRole) => {
    if (role === "super_admin") {
      return (
        <span className="rounded-xl bg-[#DDD6FE] p-1 font-bold text-[#7C3AED]">
          {getAdminRoleLabel("super_admin")}
        </span>
      );
    }

    if (role === "user_admin") {
      return (
        <span className="rounded-xl bg-[#DBEAFE] p-1 font-bold text-[#3B7BF8]">
          {getAdminRoleLabel("user_admin")}
        </span>
      );
    }

    return (
      <span className="rounded-xl bg-[#FED7AA] p-1 font-bold text-[#EA580C]">
        {getAdminRoleLabel("ai_admin")}
      </span>
    );
  };

  const tableColSpan =
    selectedRole === "doctor" || selectedRole === "admin" ? 7 : 6;

  return (
    <div className="w-full p-6">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-700/70 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold text-slate-900 dark:text-slate-100">
              {t("userManagement.title")}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 dark:text-slate-500">
              {t("userManagement.subtitle")}
            </p>
          </div>
        </div>

        {error ? (
          <div className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/30 dark:bg-red-900/20 dark:text-red-400">
            {localizeErrorMessage(error, t)}
          </div>
        ) : null}

        {isLoading ? (
          <div className="mb-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400 dark:text-slate-500">
            {t("userManagement.loading")}
          </div>
        ) : null}

        <ul className="m-0 grid w-full list-none grid-cols-1 gap-4 p-0 md:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map((item) => (
            <OverviewCard key={item.title} {...item} />
          ))}
        </ul>

        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 p-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2">
              {roleTabs.map((item) => (
                <Button
                  key={item.key}
                  type="button"
                  variant={selectedRole === item.key ? "outline" : "ghost"}
                  size="sm"
                  className={`rounded-xl px-3 ${selectedRole === item.key ? "border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800 text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400 dark:text-slate-500"}`}
                  onClick={() => changeRole(item.key)}
                >
                  {item.label}
                  <Badge
                    variant="outline"
                    className="ml-1 h-4 px-1.5 text-[10px] leading-none"
                  >
                    {item.count}
                  </Badge>
                </Button>
              ))}
              <Button
                type="button"
                variant={selectedRole === "all" ? "outline" : "ghost"}
                size="sm"
                className={`rounded-xl px-3 ${selectedRole === "all" ? "border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800 text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400 dark:text-slate-500"}`}
                onClick={() => changeRole("all")}
              >
                {t("userManagement.tabs.all")}
                <Badge
                  variant="outline"
                  className="ml-1 h-4 px-1.5 text-[10px] leading-none"
                >
                  {users.length}
                </Badge>
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearch(e.target.value)}
                  placeholder={t("userManagement.searchPlaceholder")}
                  className="h-9 w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:border-slate-700 dark:bg-slate-900 pl-9 pr-3 text-xs text-slate-700 dark:text-slate-200 outline-none ring-brand/30 transition focus:ring-2"
                />
              </div>
              {isSuperAdmin && selectedRole === "admin" ? (
                <Button
                  onClick={handleOpenAddAdminModal}
                  disabled={isCreatingAdmin}
                >
                  {isCreatingAdmin ? t("userManagement.creating") : t("userManagement.addAdmin")}
                </Button>
              ) : null}
            </div>
          </div>

          <div
            className="overflow-x-auto max-h-[500px] overflow-y-auto"
            onScroll={() => {
              if (openActionUserId) {
                closeActionMenu();
              }
            }}
          >
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent sticky top-0 bg-white dark:bg-slate-900 z-10 shadow-sm">
                  <TableHead className="px-3 text-xs text-slate-400 dark:text-slate-500">
                    {t("userManagement.table.user")}
                  </TableHead>
                  <TableHead className="px-3 text-xs text-slate-400 dark:text-slate-500">
                    {t("userManagement.table.email")}
                  </TableHead>
                  {selectedRole === "doctor" ? (
                    <TableHead className="px-3 text-xs text-slate-400 dark:text-slate-500">
                      {t("userManagement.table.specialty")}
                    </TableHead>
                  ) : null}
                  {isSuperAdmin && selectedRole === "admin" ? (
                    <TableHead className="px-3 text-xs text-slate-400 dark:text-slate-500">
                      {t("userManagement.table.assignedRole")}
                    </TableHead>
                  ) : null}
                  <TableHead className="px-3 text-xs text-slate-400 dark:text-slate-500">
                    {t("userManagement.table.location")}
                  </TableHead>
                  <TableHead className="px-3 text-xs text-slate-400 dark:text-slate-500">
                    {t("userManagement.table.joined")}
                  </TableHead>
                  <TableHead className="px-3 text-xs text-slate-400 dark:text-slate-500">
                    {t("userManagement.table.status")}
                  </TableHead>
                  <TableHead className="px-3 text-xs text-slate-400 dark:text-slate-500">
                    {t("userManagement.table.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={`skeleton-${i}`}>
                    <TableCell className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <Skeleton className="h-8 w-8 rounded-full" />
                      </div>
                    </TableCell>
                    <TableCell className="px-3"><Skeleton className="h-5 w-40" /></TableCell>
                    {selectedRole === "doctor" ? <TableCell className="px-3"><Skeleton className="h-5 w-24" /></TableCell> : null}
                    {selectedRole === "admin" ? <TableCell className="px-3"><Skeleton className="h-5 w-24" /></TableCell> : null}
                    <TableCell className="px-3"><Skeleton className="h-5 w-32" /></TableCell>
                    <TableCell className="px-3"><Skeleton className="h-5 w-24" /></TableCell>
                    <TableCell className="px-3"><Skeleton className="h-5 w-16" /></TableCell>
                    <TableCell className="px-3"><Skeleton className="h-6 w-6 rounded-md" /></TableCell>
                  </TableRow>
                ))
              ) : paginatedUsers.length > 0 ? (
                paginatedUsers.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          name={user.name}
                          url={user.avatarUrl}
                          isOnline={Boolean(user.isOnline)}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="px-3 text-sm text-slate-500 dark:text-slate-400">
                      {user.email}
                    </TableCell>
                    {selectedRole === "doctor" ? (
                      <TableCell className="px-3 text-sm text-slate-500 dark:text-slate-400">
                        <span className="bg-[#DBEAFE] dark:bg-blue-900/30 p-1 rounded-xl text-[#3B7BF8] dark:text-blue-400">
                          {user.specialty || "-"}
                        </span>
                      </TableCell>
                    ) : null}
                    {isSuperAdmin && selectedRole === "admin" ? (
                      <TableCell className="px-3 text-sm text-slate-500 dark:text-slate-400">
                        {getAssignedRoleBadge(user.assigned_role)}
                      </TableCell>
                    ) : null}
                    <TableCell className="px-3 text-sm text-slate-500 dark:text-slate-400">
                      {user.location}
                    </TableCell>
                    <TableCell className="px-3 text-sm text-slate-500 dark:text-slate-400">
                      {formatJoinedDate(user.joined, dateLocale)}
                    </TableCell>
                    <TableCell className="px-3">
                      <Badge
                        variant="outline"
                        className={`h-5 rounded-full border px-2 text-[10px] font-medium ${
                          user.status === "active"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-900/30 dark:bg-emerald-900/20 dark:text-emerald-400"
                            : "border-red-200 bg-red-50 text-red-500 dark:border-red-900/30 dark:bg-red-900/20 dark:text-red-400"
                        }`}
                      >
                        <ShieldCheck className="mr-1 h-3 w-3" />
                        {user.status === "active" ? t("userManagement.table.active") : t("userManagement.table.banned")}
                      </Badge>
                    </TableCell>
                    <TableCell className="px-3 text-left text-slate-400 dark:text-slate-500">
                      <div
                        className="relative inline-block"
                        data-actions-root="true"
                      >
                        <button
                          type="button"
                          onMouseDown={(event) => event.stopPropagation()}
                          className="h-6 w-6 cursor-pointer rounded-md p-1 transition-colors hover:bg-slate-100 dark:bg-slate-800"
                          onClick={(event) =>
                            handleToggleActionMenu(event, user.id)
                          }
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>

                        {openActionUserId === user.id ? (
                          <ActionCard
                            onClickOutside={closeActionMenu}
                            actions={createActionList(user)}
                            anchorRect={openActionRect}
                          />
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={tableColSpan}
                    className="px-3 py-16 text-center"
                  >
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-16 h-16 bg-slate-50 dark:bg-slate-800/50 rounded-full flex items-center justify-center mb-4">
                        <Database className="w-8 h-8 text-slate-400 dark:text-slate-500" />
                      </div>
                      <h3 className="text-slate-900 dark:text-slate-100 font-medium mb-1">{t("userManagement.table.noUsers")}</h3>
                      <p className="text-slate-500 dark:text-slate-400 dark:text-slate-500 text-sm">{t("userManagement.table.tryAdjusting")}</p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

          <div className="flex flex-col gap-3 border-t border-slate-200 dark:border-slate-700 px-3 py-2 text-xs text-slate-400 dark:text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <p>
              {t("userManagement.pagination.showing", {
                shown: paginatedUsers.length,
                total: filteredUsers.length,
                defaultValue: `Showing ${paginatedUsers.length} of ${filteredUsers.length} results`,
              })}
            </p>

            <Pagination className="mx-0 w-auto justify-end">
              <PaginationContent>
                <PaginationItem>
                  <PaginationPrevious
                    href="#"
                    text=""
                    className={
                      currentPage === 1 ? "pointer-events-none opacity-40" : ""
                    }
                    onClick={(e) => {
                      e.preventDefault();
                      goToPage(currentPage - 1);
                    }}
                  />
                </PaginationItem>

                {Array.from({ length: totalPages }).map((_, index) => {
                  const page = index + 1;
                  return (
                    <PaginationItem key={page}>
                      <PaginationLink
                        href="#"
                        isActive={page === currentPage}
                        onClick={(e) => {
                          e.preventDefault();
                          goToPage(page);
                        }}
                        className="h-7 w-7 rounded-lg text-xs"
                      >
                        {page}
                      </PaginationLink>
                    </PaginationItem>
                  );
                })}

                <PaginationItem>
                  <PaginationNext
                    href="#"
                    text=""
                    className={
                      currentPage === totalPages
                        ? "pointer-events-none opacity-40"
                        : ""
                    }
                    onClick={(e) => {
                      e.preventDefault();
                      goToPage(currentPage + 1);
                    }}
                  />
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          </div>
        </div>

        <AddAdminModal
          isOpen={isAddAdminModalOpen}
          fullName={newAdminFullName}
          email={newAdminEmail}
          password={newAdminPassword}
          role={newAdminRole}
          errorMessage={addAdminError}
          isSubmitting={isCreatingAdmin}
          onChangeFullName={setNewAdminFullName}
          onChangeEmail={setNewAdminEmail}
          onChangePassword={setNewAdminPassword}
          onChangeRole={setNewAdminRole}
          onClose={handleCloseAddAdminModal}
          onAdd={handleCreateAdmin}
        />

        {/* TODO: handle profile */}
        <ProfileModal
          id={selectedUserId || ""}
          isOpen={isProfileModalOpen}
          onClose={handleCloseProfileModal}
          profileSeed={
            profileData
              ? {
                  ...profileData,
                  doctor_review_metrics: profileData.doctor_review_metrics
                    ? {
                        average_rating:
                          profileData.doctor_review_metrics.average_rating,
                        total_reviews:
                          profileData.doctor_review_metrics.total_reviews,
                        rating_distribution: Object.fromEntries(
                          Object.entries(
                            profileData.doctor_review_metrics
                              .rating_distribution ?? {},
                          ).map(([star, count]) => [
                            Number(star),
                            Number(count ?? 0),
                          ]),
                        ) as Record<number, number>,
                      }
                    : undefined,
                }
              : selectedUser
                ? {
                    id: selectedUser.id,
                    full_name: selectedUser.name,
                    email: selectedUser.email,
                    role: selectedUser.role,
                    account_status: selectedUser.status,
                    created_at: selectedUser.joined,
                    address_display: selectedUser.location,
                    avatar_url: selectedUser.avatarUrl,
                  }
                : undefined
          }
          reportViewer={
            currentAdmin && currentAdmin.id !== selectedUserId
              ? {
                  id: currentAdmin.id,
                  name:
                    currentAdmin.name ||
                    currentAdmin.email ||
                    t("profile.roles.admin", "Admin"),
                  role: "admin",
                }
              : undefined
          }
          onSubmitReport={handleSubmitProfileReport}
        />

        {/* Lock User Reason Modal */}
        {lockModalUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Lock className="h-5 w-5 text-red-600" />
                {t("userManagement.lockModal.title")}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {t("userManagement.lockModal.desc")}
              </p>

              <div className="my-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {lockModalUser.name}
                </div>
                <div className="text-slate-500">
                  {lockModalUser.email} •{" "}
                  {t(`profile.roles.${lockModalUser.role}`, lockModalUser.role)}
                </div>
              </div>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t("userManagement.lockModal.reasonLabel")}
              </label>
              <textarea
                rows={3}
                value={lockReason}
                onChange={(e) => setLockReason(e.target.value)}
                placeholder={t("userManagement.lockModal.reasonPlaceholder")}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-red-500"
              />

              <div className="flex justify-end gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLockModalUser(null)}
                >
                  {t("common.cancel")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="bg-red-600 hover:bg-red-700 text-white"
                  onClick={() => void handleConfirmLockUser()}
                  disabled={isBanning}
                >
                  {t("userManagement.actions.lockUser")}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* User Operational Summary Modal */}
        {operationalSummaryUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-blue-600" />
                    {t("userManagement.operationalSummary.title")}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {operationalSummaryUser.name} • {operationalSummaryUser.email}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setOperationalSummaryUser(null)}
                >
                  ✕
                </Button>
              </div>

              <div className="space-y-3 py-4 text-xs">
                {isOperationalLoading ? (
                  <div className="grid grid-cols-2 gap-3">
                    {Array.from({ length: 4 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800"
                      >
                        <Skeleton className="h-3 w-20 mb-2" />
                        <Skeleton className="h-5 w-28" />
                      </div>
                    ))}
                  </div>
                ) : operationalError ? (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
                    {localizeErrorMessage(operationalError, t)}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                      <div className="text-slate-400 uppercase text-[10px] font-bold">
                        {t("userManagement.accountStatus")}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1 capitalize">
                        {(operationalDetails?.profile?.accountStatus ?? operationalSummaryUser.status) === "active"
                          ? t("userManagement.statusActive")
                          : t("userManagement.statusLocked")}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                      <div className="text-slate-400 uppercase text-[10px] font-bold">
                        {t("userManagement.roleVerification")}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1">
                        {operationalSummaryUser.role === "doctor"
                          ? operationalDetails?.profile?.doctorProfile?.verificationStatus === "pending"
                            ? t("docVerification.table.pending", "Pending")
                            : operationalDetails?.profile?.doctorProfile?.verificationStatus === "rejected"
                              ? t("docVerification.table.rejected", "Rejected")
                              : t("userManagement.doctorApproved")
                          : operationalSummaryUser.role === "admin"
                            ? getAdminRoleLabel(operationalSummaryUser.assigned_role)
                            : t("userManagement.patient")}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                      <div className="text-slate-400 uppercase text-[10px] font-bold">
                        {t("userManagement.presence.label", "Presence")}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-1.5">
                        <span
                          className={`inline-block h-2 w-2 rounded-full ${
                            operationalSummaryUser.isOnline || operationalDetails?.profile?.isOnline
                              ? "bg-emerald-500"
                              : "bg-slate-400"
                          }`}
                        />
                        {operationalSummaryUser.isOnline || operationalDetails?.profile?.isOnline
                          ? t("userManagement.presence.online", "Online")
                          : t("userManagement.presence.offline", "Offline")}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                      <div className="text-slate-400 uppercase text-[10px] font-bold">
                        {operationalSummaryUser.role === "doctor"
                          ? t("userManagement.doctorRating", "Doctor rating")
                          : t("userManagement.contactPhone", "Phone")}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1 flex items-center gap-1">
                        {operationalSummaryUser.role === "doctor" ? (
                          operationalDetails?.doctorRating ? (
                            <>
                              <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500" />
                              <span>
                                {operationalDetails.doctorRating.averageRating.toFixed(1)} (
                                {String(operationalDetails.doctorRating.totalReviews ?? 0)})
                              </span>
                            </>
                          ) : (
                            "—"
                          )
                        ) : (
                          operationalDetails?.profile?.phoneNumber || "—"
                        )}
                      </div>
                    </div>
                  </div>
                )}

                <div className="p-3 rounded-xl border border-amber-200/70 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300">
                  <strong>
                    {t("userManagement.privacyBoundaryTitle")}
                  </strong>{" "}
                  {t("userManagement.privacyBoundaryDesc")}
                </div>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setOperationalSummaryUser(null)}
                >
                  {t("common.close")}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Doctor Booking Settings Modal (E1 Admin Override) */}
        <DoctorBookingSettingsModal
          doctor={bookingSettingsDoctor}
          onClose={() => setBookingSettingsDoctor(null)}
        />

      </div>
    </div>
  );
}
