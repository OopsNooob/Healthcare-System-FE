import { useAuthStore } from "../store/useAuthStore";
import { normalizeAdminRole } from "../types/auth";
import { Sidebar, type SidebarRole } from "./sidebar";
import { TopHeader } from "./top-header";
import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router-dom";

type LayoutProps = {
  onLogout?: () => Promise<void> | void;
  showNotifications?: boolean;
  notifications?: Parameters<typeof TopHeader>[0]["notifications"];
  notificationsUnreadCount?: Parameters<typeof TopHeader>[0]["unreadCount"];
  notificationsLoading?: Parameters<typeof TopHeader>[0]["isLoading"];
  notificationsRefreshing?: Parameters<typeof TopHeader>[0]["isRefreshing"];
  notificationsMarkingAll?: Parameters<typeof TopHeader>[0]["isMarkingAll"];
  notificationsError?: Parameters<typeof TopHeader>[0]["error"];
  onRefreshNotifications?: Parameters<typeof TopHeader>[0]["onRefresh"];
  onMarkAllNotificationsRead?: Parameters<
    typeof TopHeader
  >[0]["onMarkAllAsRead"];
  onMarkNotificationRead?: Parameters<typeof TopHeader>[0]["onMarkAsRead"];
  onDeleteNotification?: Parameters<typeof TopHeader>[0]["onDelete"];
  onPrimaryNotificationAction?: Parameters<
    typeof TopHeader
  >[0]["onPrimaryAction"];
};

export function Layout({
  onLogout,
  showNotifications = true,
  notifications,
  notificationsUnreadCount,
  notificationsLoading,
  notificationsRefreshing,
  notificationsMarkingAll,
  notificationsError,
  onRefreshNotifications,
  onMarkAllNotificationsRead,
  onMarkNotificationRead,
  onDeleteNotification,
  onPrimaryNotificationAction,
}: LayoutProps) {
  const { pathname, search } = useLocation();
  const mainRef = useRef<HTMLElement | null>(null);

  const user = useAuthStore((state) => state.user);
  const userRole = (user?.role as SidebarRole) || "admin";
  const adminRole = user?.adminRole ? normalizeAdminRole(user.adminRole) : undefined;

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname, search]);

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-[#020817]">
      <Sidebar userRole={userRole} adminRole={adminRole} onLogout={onLogout} />
      <div className="flex-1 flex flex-col overflow-hidden">
        <TopHeader
          showNotifications={showNotifications}
          notifications={notifications}
          unreadCount={notificationsUnreadCount}
          isLoading={notificationsLoading}
          isRefreshing={notificationsRefreshing}
          isMarkingAll={notificationsMarkingAll}
          error={notificationsError}
          onRefresh={onRefreshNotifications}
          onMarkAllAsRead={onMarkAllNotificationsRead}
          onMarkAsRead={onMarkNotificationRead}
          onDelete={onDeleteNotification}
          onPrimaryAction={onPrimaryNotificationAction}
        />
        <main ref={mainRef} className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
