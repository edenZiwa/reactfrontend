import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { apiRequest } from "../services/api.js";

export default function NotificationBell({ navigate }) {
  const { user, status } = useAuth();
  const [unread, setUnread] = useState(0);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    if (status !== "authenticated" || !user?.id) { setUnread(0); setFailed(false); return; }
    try {
      const data = await apiRequest("/notifications?limit=1&offset=0");
      setUnread(Number(data.unreadCount) || 0);
      setFailed(false);
    } catch (error) {
      if (error?.name !== "AbortError") setFailed(true);
    }
  }, [status, user?.id]);

  useEffect(() => {
    refresh();
    if (status !== "authenticated") return undefined;
    const timer = window.setInterval(refresh, 60000);
    const onFocus = () => refresh();
    const onInboxChanged = () => refresh();
    window.addEventListener("focus", onFocus);
    window.addEventListener("gom:notifications-updated", onInboxChanged);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("gom:notifications-updated", onInboxChanged);
    };
  }, [refresh, status]);

  if (status !== "authenticated") return null;
  return (
    <button type="button" className="btn btn-outline-success btn-sm position-relative gom-notification-bell"
      onClick={() => navigate?.("/notification-center")} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      title="Notifications">
      <i className="bi bi-bell" aria-hidden="true" />
      <span className="ms-1 d-none d-sm-inline">Notifications</span>
      {unread > 0 && <span className="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger">{unread > 99 ? "99+" : unread}<span className="visually-hidden"> unread notifications</span></span>}
      {failed && <span className="visually-hidden">Notification count temporarily unavailable</span>}
    </button>
  );
}
