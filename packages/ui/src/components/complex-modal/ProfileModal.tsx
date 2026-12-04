import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  AlertTriangle,
  Bot,
  Building,
  Calendar,
  CheckCircle2,
  Contact,
  Flag,
  Mail,
  MapPin,
  Phone,
  Radical,
  ShieldAlert,
  ShieldCheck,
  ShieldUser,
  Star,
  Stethoscope,
  TriangleAlert,
  User,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ReportModal, type ReportActor, type ReportType } from "./ReportModal";

type UserRole = "admin" | "patient" | "doctor";
type AccountStatus = "active" | "banned";

type InformationProperty = {
  fieldKey: keyof typeof FIELD_META;
  value: string;
};

type ProfileReport = {
  id: string;
  reason: string;
  date: string;
  resolved: boolean;
};

type DoctorReview = {
  id: string;
  reviewer_name: string;
  reviewer_avatar_initials?: string;
  rating: number;
  comment: string;
  created_at: string;
};

type DoctorReviewMetrics = {
  average_rating: number;
  total_reviews: number;
  rating_distribution: Record<number, number>;
};

type DoctorRoleSpecific = {
  specialty?: string;
  workplace?: string;
  experience_years?: number;
  verified_at?: string;
  verification_status?: "pending" | "approved" | "rejected";
};

type ProfileData = {
  id: string;
  full_name: string;
  email: string;
  phone_number: string;
  gender: string;
  account_status: AccountStatus;
  created_at: string;
  address_display: string;
  role: UserRole;
  avatar_url?: string;
  reports?: ProfileReport[];
  doctor_reviews?: DoctorReview[];
  doctor_review_metrics?: DoctorReviewMetrics;
  role_specific?: DoctorRoleSpecific;
};

type ProfileModalProps = {
  id?: string;
  isOpen: boolean;
  onClose: () => void;
  profileSeed?: Partial<ProfileData>;
  reportViewer?: ReportActor;
  onSubmitReport?: (payload: {
    target: ReportActor;
    reporter: ReportActor;
    reportType: ReportType;
    reason: string;
  }) => void | Promise<void>;
};

function initialsFromName(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

const ROLE_META: Record<
  UserRole,
  { labelKey: string; fallbackLabel: string; icon: ReactNode; badgeClassName: string }
> = {
  admin: {
    labelKey: "profileModal.roles.admin",
    fallbackLabel: "Admin",
    icon: <ShieldUser className="h-4 w-4" />,
    badgeClassName:
      "bg-violet-50 text-violet-600 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60",
  },
  doctor: {
    labelKey: "profileModal.roles.doctor",
    fallbackLabel: "Doctor",
    icon: <Stethoscope className="h-4 w-4" />,
    badgeClassName:
      "bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/60",
  },
  patient: {
    labelKey: "profileModal.roles.patient",
    fallbackLabel: "Patient",
    icon: <UserRound className="h-4 w-4" />,
    badgeClassName:
      "bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
  },
};

type AccountStatusMetaEntry = {
  labelKey: string;
  fallbackLabel: string;
  icon: ReactNode;
  badgeClassName: string;
};

const DEFAULT_ACCOUNT_STATUS_META: AccountStatusMetaEntry = {
  labelKey: "profileModal.status.active",
  fallbackLabel: "Active",
  icon: <CheckCircle2 className="h-3.5 w-3.5" />,
  badgeClassName:
    "text-emerald-600 bg-emerald-50 border-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60",
};

const ACCOUNT_STATUS_META: Record<string, AccountStatusMetaEntry> = {
  active: DEFAULT_ACCOUNT_STATUS_META,
  banned: {
    labelKey: "profileModal.status.banned",
    fallbackLabel: "Banned",
    icon: <ShieldAlert className="h-3.5 w-3.5" />,
    badgeClassName:
      "text-red-600 bg-red-50 border-red-100 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/60",
  },
  pending_verification: {
    labelKey: "profileModal.status.pending_verification",
    fallbackLabel: "Pending verification",
    icon: <ShieldAlert className="h-3.5 w-3.5" />,
    badgeClassName:
      "text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60",
  },
};

const FIELD_META = {
  email: {
    labelKey: "profileModal.fields.email",
    fallbackLabel: "Email",
    icon: Mail,
  },
  phone_number: {
    labelKey: "profileModal.fields.phone_number",
    fallbackLabel: "Phone",
    icon: Phone,
  },
  gender: {
    labelKey: "profileModal.fields.gender",
    fallbackLabel: "Gender",
    icon: Contact,
  },
  created_at: {
    labelKey: "profileModal.fields.created_at",
    fallbackLabel: "Member since",
    icon: Calendar,
  },
  address_display: {
    labelKey: "profileModal.fields.address_display",
    fallbackLabel: "Address",
    icon: MapPin,
  },
  specialty: {
    labelKey: "profileModal.fields.specialty",
    fallbackLabel: "Specialty",
    icon: Stethoscope,
  },
  experience_years: {
    labelKey: "profileModal.fields.experience_years",
    fallbackLabel: "Experience",
    icon: Radical,
  },
  workplace: {
    labelKey: "profileModal.fields.workplace",
    fallbackLabel: "Workplace",
    icon: Building,
  },
  verified_at: {
    labelKey: "profileModal.fields.verified_at",
    fallbackLabel: "Verified at",
    icon: ShieldCheck,
  },
} as const;

const COMMON_INFO_FIELD_KEYS: Array<keyof typeof FIELD_META> = [
  "email",
  "phone_number",
  "gender",
  "created_at",
  "address_display",
];

const DOCTOR_INFO_FIELD_KEYS: Array<keyof typeof FIELD_META> = [
  "specialty",
  "workplace",
  "experience_years",
  "verified_at",
];

const REPORT_REASON_META: Record<
  string,
  {
    labelKey: string;
    fallbackLabel: string;
    icon: LucideIcon;
    iconClassName: string;
  }
> = {
  spam: {
    labelKey: "profileModal.reportReasons.spam",
    fallbackLabel: "Spam",
    icon: ShieldAlert,
    iconClassName: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300",
  },
  harassment: {
    labelKey: "profileModal.reportReasons.harassment",
    fallbackLabel: "Harassment",
    icon: AlertTriangle,
    iconClassName: "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-300",
  },
  misinformation: {
    labelKey: "profileModal.reportReasons.misinformation",
    fallbackLabel: "Misinformation",
    icon: TriangleAlert,
    iconClassName: "bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-300",
  },
  inappropriate_content: {
    labelKey: "profileModal.reportReasons.inappropriate_content",
    fallbackLabel: "Inappropriate",
    icon: Flag,
    iconClassName: "bg-pink-50 text-pink-600 dark:bg-pink-950/40 dark:text-pink-300",
  },
  impersonation: {
    labelKey: "profileModal.reportReasons.impersonation",
    fallbackLabel: "Impersonation",
    icon: User,
    iconClassName: "bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300",
  },
  fraud: {
    labelKey: "profileModal.reportReasons.fraud",
    fallbackLabel: "Fraud",
    icon: TriangleAlert,
    iconClassName: "bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300",
  },
  ai_hallucination: {
    labelKey: "profileModal.reportReasons.ai_hallucination",
    fallbackLabel: "AI Hallucination",
    icon: Bot,
    iconClassName: "bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-300",
  },
  other: {
    labelKey: "profileModal.reportReasons.other",
    fallbackLabel: "Other",
    icon: Flag,
    iconClassName: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300",
  },
};

function InformationListItem({ fieldKey, value }: InformationProperty) {
  const { t } = useTranslation();
  const fieldMeta = FIELD_META[fieldKey];
  const Icon = fieldMeta.icon;
  const notAvailable = t("profileModal.notAvailable", "N/A");

  return (
    <li className="flex items-start gap-3 border-b border-slate-100 dark:border-slate-800 px-4 py-4 last:border-none">
      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300">
        <Icon className="h-4 w-4" />
      </span>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
          {t(fieldMeta.labelKey, fieldMeta.fallbackLabel)}
        </p>
        <p className="text-base font-semibold text-slate-700 dark:text-slate-200">
          {value || notAvailable}
        </p>
      </div>
    </li>
  );
}

function formatDate(input: string | undefined, dateLocale: string, notAvailable: string) {
  if (!input || input === "-") return notAvailable;

  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return input;

  return date.toLocaleDateString(dateLocale, {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function getDisplayValue(
  fieldKey: keyof typeof FIELD_META,
  profile: ProfileData,
  t: ReturnType<typeof useTranslation>["t"],
  dateLocale: string,
  notAvailable: string,
): string {
  if (fieldKey === "created_at") {
    return formatDate(profile.created_at, dateLocale, notAvailable);
  }

  if (fieldKey === "gender") {
    if (!profile.gender) return notAvailable;
    const normalizedGender = profile.gender.trim().toLowerCase();
    if (normalizedGender === "male") {
      return t("profileModal.genders.male", "Male");
    }
    if (normalizedGender === "female") {
      return t("profileModal.genders.female", "Female");
    }
    if (normalizedGender === "other") {
      return t("profileModal.genders.other", "Other");
    }
    return profile.gender.charAt(0).toUpperCase() + profile.gender.slice(1);
  }

  if (fieldKey === "email") return profile.email || notAvailable;
  if (fieldKey === "phone_number") return profile.phone_number || notAvailable;
  if (fieldKey === "address_display") return profile.address_display || notAvailable;

  const roleSpecific = profile.role_specific;
  if (!roleSpecific) return notAvailable;

  if (fieldKey === "specialty") return roleSpecific.specialty || notAvailable;
  if (fieldKey === "workplace") return roleSpecific.workplace || notAvailable;
  if (fieldKey === "experience_years") {
    return roleSpecific.experience_years != null
      ? t("profileModal.yearsExperience", {
          count: roleSpecific.experience_years,
          defaultValue: `${roleSpecific.experience_years} years`,
        })
      : notAvailable;
  }
  if (fieldKey === "verified_at") {
    return formatDate(roleSpecific.verified_at, dateLocale, notAvailable);
  }

  return notAvailable;
}

function ReviewItem({ review }: { review: DoctorReview }) {
  const { t } = useTranslation();
  const dateLocale = t("common.dateLocale", "en-US");
  const notAvailable = t("profileModal.notAvailable", "N/A");
  const initials = review.reviewer_avatar_initials || "U";
  const avatarColors = [
    "bg-blue-500",
    "bg-green-500",
    "bg-purple-500",
    "bg-orange-500",
  ];
  const colorIndex = (review.id.charCodeAt(0) || 0) % avatarColors.length;
  const bgColor = avatarColors[colorIndex];

  return (
    <div className="flex gap-3 border-b border-slate-100 dark:border-slate-800 px-4 py-4 last:border-none">
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ${bgColor}`}
      >
        {initials}
      </div>
      <div className="flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="font-semibold text-slate-800 dark:text-slate-100">
            {review.reviewer_name}
          </p>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {formatDate(review.created_at, dateLocale, notAvailable)}
          </p>
        </div>
        <div className="mb-2 flex items-center gap-0.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Star
              key={i}
              className={`h-3.5 w-3.5 ${
                i < review.rating
                  ? "fill-yellow-400 text-yellow-400"
                  : "text-slate-300 dark:text-slate-600"
              }`}
            />
          ))}
        </div>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {review.comment}
        </p>
      </div>
    </div>
  );
}

export function ProfileModal({
  id = "",
  isOpen,
  onClose,
  profileSeed,
  reportViewer,
  onSubmitReport,
}: ProfileModalProps) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<"overview" | "reviews">(
    "overview",
  );
  const [isReportModalOpen, setReportModalOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setActiveTab("overview");
      setReportModalOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    setActiveTab("overview");
    setReportModalOpen(false);
  }, [id, profileSeed?.id, profileSeed?.role]);

  if (!isOpen) return null;

  const dateLocale = t("common.dateLocale", "en-US");
  const notAvailable = t("profileModal.notAvailable", "N/A");

  // TODO(real-data): Preprocess/fetch profile by id in container and pass into `profileSeed`.
  const profileData: ProfileData = {
    id: profileSeed?.id || id,
    full_name: profileSeed?.full_name ?? "",
    email: profileSeed?.email ?? "",
    phone_number: profileSeed?.phone_number ?? "",
    gender: profileSeed?.gender ?? "",
    account_status: profileSeed?.account_status ?? "active",
    created_at: profileSeed?.created_at ?? "",
    address_display: profileSeed?.address_display ?? "",
    role: profileSeed?.role ?? "patient",
    avatar_url: profileSeed?.avatar_url,
    reports: profileSeed?.reports,
    doctor_reviews: profileSeed?.doctor_reviews,
    doctor_review_metrics: profileSeed?.doctor_review_metrics,
    role_specific: profileSeed?.role_specific,
  };
  const reports = profileData.reports ?? [];
  const doctorReviews = profileData.doctor_reviews ?? [];
  const doctorReviewMetrics = profileData.doctor_review_metrics ?? {
    average_rating: 0,
    total_reviews: 0,
    rating_distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  };
  const userRole = profileData.role;

  const avatarUrl = profileData.avatar_url || "";
  const name = profileData.full_name || id || "";

  const roleMeta = ROLE_META[userRole] ?? ROLE_META.patient;
  const accountStatusMeta =
    ACCOUNT_STATUS_META[profileData.account_status] ??
    DEFAULT_ACCOUNT_STATUS_META;

  const reportSenderRole =
    userRole === "doctor" || userRole === "patient" ? userRole : "admin";

  const handleSubmitReport = (payload: {
    target: ReportActor;
    reporter: ReportActor;
    reportType: ReportType;
    reason: string;
  }) => {
    void onSubmitReport?.(payload);
    setReportModalOpen(false);
  };

  return (
    <div className="fixed inset-0 z-1000 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-[760px] overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-[#F9FAFB] dark:bg-slate-950 shadow-2xl">
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between px-6 py-4">
            <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {t("profileModal.title", "User Profile")}
            </h2>
            <button
              type="button"
              aria-label={t("common.close", "Close")}
              onClick={onClose}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {userRole === "doctor" && (
            <div className="flex border-t border-slate-200 dark:border-slate-800 px-6">
              <button
                type="button"
                onClick={() => setActiveTab("overview")}
                className={`cursor-pointer px-4 py-3 text-sm font-medium transition-colors ${
                  activeTab === "overview"
                    ? "border-b-2 border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                {t("profileModal.tabs.overview", "Overview")}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("reviews")}
                className={`cursor-pointer px-4 py-3 text-sm font-medium transition-colors ${
                  activeTab === "reviews"
                    ? "border-b-2 border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                }`}
              >
                {t("profileModal.tabs.reviews", "Reviews")}
              </button>
            </div>
          )}
        </div>

        <div className="max-h-[calc(92vh-120px)] overflow-y-auto">
          {activeTab === "overview" ? (
            <div className="px-6 py-6 pb-6">
              <div className="mb-8 border-b border-slate-200 dark:border-slate-800 pb-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="inline-flex">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={t("profileModal.avatarAlt", "Profile avatar")}
                        className="h-24 w-24 rounded-full border-2 border-white dark:border-slate-800 object-cover shadow-md"
                      />
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-violet-500 text-3xl font-bold text-white shadow-md">
                        {initialsFromName(name) || "U"}
                      </div>
                    )}
                  </div>

                  <div className="flex-1">
                    <h3 className="text-3xl font-bold text-slate-800 dark:text-slate-100">
                      {profileData.full_name}
                    </h3>
                    <p className="mb-3 text-base text-slate-500 dark:text-slate-400">
                      {profileData.email}
                    </p>

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${accountStatusMeta.badgeClassName}`}
                      >
                        <span className="mr-1 inline-flex">
                          {accountStatusMeta.icon}
                        </span>
                        {t(accountStatusMeta.labelKey, accountStatusMeta.fallbackLabel)}
                      </Badge>

                      <Badge
                        variant="outline"
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${roleMeta.badgeClassName}`}
                      >
                        <span className="mr-1 inline-flex">
                          {roleMeta.icon}
                        </span>
                        {t(roleMeta.labelKey, roleMeta.fallbackLabel)}
                      </Badge>
                    </div>
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => setReportModalOpen(true)}
                      disabled={!reportViewer}
                      title={t("profileModal.reportProfile", "Report this profile")}
                      aria-label={t("profileModal.reportProfile", "Report this profile")}
                      className="cursor-pointer inline-flex h-10 w-10 items-center justify-center rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 transition-colors hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Flag className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              <section className="mb-4">
                <h4 className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
                  {t("profileModal.sections.basicInfo", "Basic Information")}
                </h4>

                <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <ul>
                    {COMMON_INFO_FIELD_KEYS.map((fieldKey) => (
                      <InformationListItem
                        key={fieldKey}
                        fieldKey={fieldKey}
                        value={getDisplayValue(fieldKey, profileData, t, dateLocale, notAvailable)}
                      />
                    ))}
                  </ul>
                </div>
              </section>

              {userRole === "doctor" && (
                <section className="mb-4">
                  <h4 className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
                    {t("profileModal.sections.professionalInfo", "Professional Information")}
                  </h4>
                  <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <ul>
                      {DOCTOR_INFO_FIELD_KEYS.map((key) => (
                        <InformationListItem
                          key={key}
                          fieldKey={key}
                          value={getDisplayValue(key, profileData, t, dateLocale, notAvailable)}
                        />
                      ))}
                    </ul>
                  </div>
                </section>
              )}

              {userRole !== "admin" && reports.length > 0 && (
                <section className="mb-8 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <div className="border-b border-slate-100 dark:border-slate-800 px-4 py-3">
                    <Badge
                      variant="outline"
                      className="rounded-full border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-1 text-xs font-semibold text-red-500 dark:text-red-400"
                    >
                      <AlertTriangle className="mr-1 h-3.5 w-3.5" />
                      {t("profileModal.reports.total", {
                        count: reports.length,
                        defaultValue: `Total Reports: ${reports.length}`,
                      })}
                    </Badge>
                  </div>

                  <ul>
                    {reports.map((report) => {
                      const reasonMeta = REPORT_REASON_META[report.reason];
                      const ReportIcon = reasonMeta?.icon ?? ShieldAlert;
                      const iconClassName =
                        reasonMeta?.iconClassName ??
                        "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300";
                      const reasonLabel = reasonMeta
                        ? t(reasonMeta.labelKey, reasonMeta.fallbackLabel)
                        : report.reason;

                      return (
                        <li
                          key={report.id}
                          className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-4 last:border-none"
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${iconClassName}`}
                            >
                              <ReportIcon className="h-4 w-4" />
                            </span>
                            <div>
                              <p className="font-semibold text-slate-700 dark:text-slate-200">
                                {reasonLabel}
                              </p>
                              <p className="text-sm text-slate-400 dark:text-slate-500">
                                {formatDate(report.date, dateLocale, notAvailable)}
                              </p>
                            </div>
                          </div>

                          {report.resolved ? (
                            <Badge
                              variant="outline"
                              className="rounded-full border-emerald-100 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400"
                            >
                              <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                              {t("profileModal.reports.resolved", "Resolved")}
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="rounded-full border-amber-100 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 px-3 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400"
                            >
                              {t("profileModal.reports.pending", "Pending")}
                            </Badge>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              <div className="sticky bottom-0 flex gap-3 border-t border-slate-200 dark:border-slate-800 bg-[#F9FAFB] dark:bg-slate-950 px-6 pt-4 pb-6">
                <Button
                  variant="outline"
                  className="h-11 flex-1 rounded-xl border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-200"
                  onClick={onClose}
                >
                  {t("common.close", "Close")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-6 px-6 py-6 pb-6">
              <section className="rounded-3xl border border-amber-100 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/20 p-6">
                <div className="mb-4 flex items-end justify-between">
                  <div>
                    <div className="text-5xl font-bold text-slate-900 dark:text-slate-100">
                      {doctorReviewMetrics.average_rating.toFixed(1)}
                    </div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {t("profileModal.reviews.outOfFive", "out of 5.0")}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-5 w-5 ${
                          i < Math.round(doctorReviewMetrics.average_rating)
                            ? "fill-yellow-400 text-yellow-400"
                            : "text-slate-300 dark:text-slate-600"
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <p className="mb-4 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {t("profileModal.reviews.totalCount", {
                    count: doctorReviewMetrics.total_reviews,
                    defaultValue: `${doctorReviewMetrics.total_reviews} patient reviews`,
                  })}
                </p>

                <div className="space-y-3">
                  {[5, 4, 3, 2, 1].map((rating) => {
                    const count =
                      doctorReviewMetrics.rating_distribution[rating] || 0;
                    const percentage =
                      doctorReviewMetrics.total_reviews > 0
                        ? Math.round(
                            (count / doctorReviewMetrics.total_reviews) * 100,
                          )
                        : 0;

                    return (
                      <div key={rating} className="flex items-center gap-3">
                        <div className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
                          <span>{rating}</span>
                          <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                        </div>
                        <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-yellow-400 transition-all"
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                        <p className="w-12 text-right text-xs text-slate-500 dark:text-slate-400">
                          {percentage}%
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                {doctorReviews.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    {t("profileModal.reviews.empty", "No reviews yet.")}
                  </p>
                ) : (
                  <div className="space-y-0">
                    {doctorReviews.map((review) => (
                      <ReviewItem key={review.id} review={review} />
                    ))}
                  </div>
                )}
              </section>

              <div className="flex gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                <Button
                  variant="outline"
                  className="h-11 flex-1 rounded-xl border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-200"
                  onClick={onClose}
                >
                  {t("common.close", "Close")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {reportViewer && (
        <ReportModal
          isOpen={isReportModalOpen}
          onClose={() => setReportModalOpen(false)}
          onConfirm={handleSubmitReport}
          target={{
            id: profileData.id,
            name: profileData.full_name,
            role: reportSenderRole,
          }}
          reporter={reportViewer}
        />
      )}
    </div>
  );
}
