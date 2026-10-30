// The signed-in customer's notifications (booking updates), refreshed every minute and when the tab
// regains focus. Used by the bell in NavBar.
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";

const EMPTY = { items: [], unread: 0 };

export function useNotifications(token, enabled) {
  const [data, setData] = useState(EMPTY);

  const fetchList = useCallback(
    () =>
      api
        .get("/notifications", { token })
        .then((res) => ({ items: res.notifications.map((n) => ({ ...n, at: new Date(n.at) })), unread: res.unread }))
        .catch(() => null), // offline or signed out: keep what we have
    [token]
  );

  useEffect(() => {
    if (!enabled || !token) return;
    let cancelled = false;
    const load = () => fetchList().then((d) => !cancelled && d && setData(d));
    load();
    const timer = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [enabled, token, fetchList]);

  async function markRead(ids) {
    if (!ids.length) return;
    setData((d) => ({
      items: d.items.map((n) => (ids.includes(n.id) ? { ...n, isRead: true } : n)),
      unread: Math.max(0, d.unread - d.items.filter((n) => ids.includes(n.id) && !n.isRead).length),
    }));
    await api.post("/notifications/read", { ids }, { token }).catch(() => {});
  }

  async function markAllRead() {
    setData((d) => ({ items: d.items.map((n) => ({ ...n, isRead: true })), unread: 0 }));
    await api.post("/notifications/read", { all: true }, { token }).catch(() => {});
  }

  const refresh = () => fetchList().then((d) => d && setData(d));

  return enabled ? { ...data, markRead, markAllRead, refresh } : { ...EMPTY, markRead, markAllRead, refresh };
}
