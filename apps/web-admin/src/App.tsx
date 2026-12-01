import { Layout } from "@repo/ui/layouts/layout";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { LogIn } from "./features/auth/pages/login";
import { ForgetPassword } from "./features/auth/pages/forget-password";
import { ConfirmOTP } from "./features/auth/pages/confirm-otp";
import { ChangePassword } from "./features/auth/pages/change-password";
import { ToastContainer } from "react-toastify";
import { ErrorPage } from "@repo/ui/pages/page-not-found";
import { Overview } from "./features/overview/pages/overview";
import { UserManagement } from "./features/user-management/pages/user-management";
import { DocumentVerification } from "./features/doc-verification/pages/doc-verification";
import { ViolationReport } from "./features/violation-report/pages/violation-report";
import { AIManagement } from "./features/ai_management/pages/ai_management";
import { PremiumManagement } from "./features/premium-management/pages/premium-management";
import { AppointmentManagement } from "./features/appointment-management/pages/appointment-management";
import { Profile } from "./features/profile/page/profile";
import { MedicalFacilities } from "./features/medical-facilities/pages/medical-facilities";
import { CareProgram } from "./features/care-program/pages/care-program";
import { AuditLogs } from "./features/audit-logs/pages/audit-logs";
import { NotificationCampaigns } from "./features/notification-campaigns/pages/notification-campaigns";
import { useAuthStore } from "@repo/ui/store/useAuthStore";
import { normalizeAdminRole, type AdminRole } from "@repo/ui/types/auth";
import { useEffect, useMemo, useState } from "react";
import { useLogout } from "./features/auth/hooks/useLogout";
import { getCurrentAdmin } from "./features/auth/services/get-current-admin.service";
import { ConfirmationModal } from "@repo/ui/components/complex-modal/ConfirmationModal";
import { AboutUs } from "./features/shared/pages/about-us";
import { Services } from "./features/shared/pages/services";
import { Contact } from "./features/shared/pages/contact";
import { AccountBannedModal } from "./components/AccountBannedModal";
import { useNotificationSync } from "./hooks/useNotificationSync";
import { useNotifications } from "./hooks/useNotifications";
import { useTranslation } from "react-i18next";

const ADMIN_ALLOWED_PATHS: Record<AdminRole, string[]> = {
  super_admin: [
    "/",
    "/user-management",
    "/doc-verification",
    "/care-program",
    "/medical-facilities",
    "/ai-knowledge-base",
    "/notification-campaigns",
    "/premium-management",
    "/appointments",
    "/violation-reports",
    "/audit-logs",
    "/profile",
  ],
  ai_admin: ["/", "/ai-knowledge-base", "/audit-logs", "/profile"],
  user_admin: [
    "/",
    "/user-management",
    "/doc-verification",
    "/care-program",
    "/violation-reports",
    "/audit-logs",
    "/profile",
  ],
};

function SessionExpiredModal() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState(t('auth.sessionExpiredMsg'));
  const navigate = useNavigate();
  const clearAuthState = useAuthStore((state) => state.logout);

  useEffect(() => {
    const handleSessionExpired = (event: Event) => {
      const customEvent = event as CustomEvent<{ message?: string }>;
      setMessage(
        customEvent.detail?.message ?? t('auth.sessionExpiredMsg'),
      );
      setIsOpen(true);
    };

    window.addEventListener("auth:session-expired", handleSessionExpired);

    return () => {
      window.removeEventListener("auth:session-expired", handleSessionExpired);
    };
  }, [t]);

  const handleConfirm = async () => {
    setIsOpen(false);
    clearAuthState();
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
    navigate("/login", { replace: true });
  };

  return (
    <ConfirmationModal
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      onConfirm={handleConfirm}
      title={t('auth.sessionExpired')}
      message={message}
      confirmText={t('auth.logInAgain')}
      cancelText={t('auth.close')}
      variant="warning"
    />
  );
}

function ProtectedRoutes() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);
  const updateCurrentUser = useAuthStore((state) => state.updateCurrentUser);
  const location = useLocation();
  const [roleSynced, setRoleSynced] = useState(Boolean(user?.adminRole));

  const { logout } = useLogout();
  const {
    notifications,
    unreadCount,
    isLoading: notificationsLoading,
    isRefreshing: notificationsRefreshing,
    isMarkingAll: notificationsMarkingAll,
    error: notificationsError,
    refresh: refreshNotifications,
    markAllAsRead: markAllNotificationsRead,
    markAsRead: markNotificationRead,
    remove: deleteNotification,
  } = useNotifications({ enabled: isAuthenticated });

  const headerNotifications = useMemo(
    () =>
      notifications.map((item) => ({
        id: item.id,
        title: item.title,
        message: item.message,
        createdAt: item.createdAt,
        read: item.isRead,
        type: item.type,
      })),
    [notifications],
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    void getCurrentAdmin()
      .then((currentAdmin) => {
        if (cancelled) return;
        updateCurrentUser({
          adminRole: currentAdmin.adminRole,
          name: currentAdmin.fullName,
          avatar: currentAdmin.avatarUrl,
        });
        setRoleSynced(true);
      })
      .catch(() => {
        if (!cancelled) setRoleSynced(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, updateCurrentUser]);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (roleSynced && user?.role === "admin") {
    const effectiveRole = normalizeAdminRole(user.adminRole);
    const allowedPaths = ADMIN_ALLOWED_PATHS[effectiveRole];
    if (allowedPaths && !allowedPaths.includes(location.pathname)) {
      return <Navigate to="/" replace />;
    }
  }

  return (
    <Layout
      onLogout={logout}
      notifications={headerNotifications}
      notificationsUnreadCount={unreadCount}
      notificationsLoading={notificationsLoading}
      notificationsRefreshing={notificationsRefreshing}
      notificationsMarkingAll={notificationsMarkingAll}
      notificationsError={notificationsError}
      onRefreshNotifications={() => {
        void refreshNotifications();
      }}
      onMarkAllNotificationsRead={() => {
        void markAllNotificationsRead();
      }}
      onMarkNotificationRead={(id) => {
        void markNotificationRead(id);
      }}
      onDeleteNotification={(id) => {
        void deleteNotification(id);
      }}
    />
  );
}

function App() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const userId = useAuthStore((state) => state.user?.id);
  useNotificationSync(isAuthenticated ? (userId ?? null) : null);

  const [hasHydrated, setHasHydrated] = useState(
    useAuthStore.persist.hasHydrated(),
  );

  useEffect(() => {
    const unsubscribeHydrate = useAuthStore.persist.onHydrate(() => {
      setHasHydrated(false);
    });

    const unsubscribeFinishHydration = useAuthStore.persist.onFinishHydration(
      () => {
        setHasHydrated(true);
      },
    );

    return () => {
      unsubscribeHydrate();
      unsubscribeFinishHydration();
    };
  }, []);

  if (!hasHydrated) {
    return null;
  }

  return (
    <>
      <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar
        closeOnClick
        pauseOnHover
        draggable={false}
        toastStyle={{ zIndex: 9999 }}
      />
      <BrowserRouter>
        <AccountBannedModal />
        <SessionExpiredModal />
        <Routes>
          {/* Authentication */}
          <Route path="/login" element={<LogIn />} />
          <Route path="/forget-password" element={<ForgetPassword />} />
          <Route path="/confirm-otp" element={<ConfirmOTP />} />
          <Route path="/change-password" element={<ChangePassword />} />
          <Route path="/about-us" element={<AboutUs />} />
          <Route path="/services" element={<Services />} />
          <Route path="/contact" element={<Contact />} />

          <Route element={<ProtectedRoutes />}>
            <Route index element={<Overview />} />
            <Route path="/user-management" element={<UserManagement />} />
            <Route path="/doc-verification" element={<DocumentVerification />} />
            <Route path="/ai-knowledge-base" element={<AIManagement />} />
            <Route path="/notification-campaigns" element={<NotificationCampaigns />} />
            <Route path="/premium-management" element={<PremiumManagement />} />
            <Route path="/appointments" element={<AppointmentManagement />} />
            <Route path="/violation-reports" element={<ViolationReport />} />
            <Route path="/medical-facilities" element={<MedicalFacilities />} />
            <Route path="/care-program" element={<CareProgram />} />
            <Route path="/audit-logs" element={<AuditLogs />} />
            <Route path="/profile" element={<Profile />} />
          </Route>
          <Route path="/page-not-found" element={<ErrorPage />} />
          <Route path="*" element={<Navigate to="/page-not-found" replace />} />
        </Routes>
      </BrowserRouter>
    </>
  );
}

export default App;
