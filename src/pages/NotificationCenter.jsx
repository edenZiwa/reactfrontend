import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthProvider.jsx";
import { apiRequest } from "../services/api.js";
import { API_ORIGIN } from "../services/api-config.js";

const PAGE_SIZE = 50;
const notifyInboxChanged = () => window.dispatchEvent(new Event("gom:notifications-updated"));

async function getCsrfHeaders() {
  const response = await fetch(`${API_ORIGIN}/auth/csrf`, { credentials: "include", cache: "no-store", headers: { Accept: "application/json" } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.csrfToken) throw new Error(data.error || data.message || "Your secure session could not be verified. Please try again.");
  return { "X-CSRF-Token": data.csrfToken };
}

const FILTERS = [
  ["all","All updates"],["announcements","Announcements"],["programs","Programs"],
  ["events","Events"],["impact","Impact"],["sponsorship","Sponsorship"],
  ["volunteers","Volunteers"],["prayer","Prayer"],["account","Account"],["system","System"]
];
const formatDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat("en-UG",{dateStyle:"medium",timeStyle:"short"}).format(date);
};

export default function NotificationCenter({ navigate }) {
  const { status } = useAuth();
  const [items,setItems] = useState([]);
  const [filter,setFilter] = useState("all");
  const [unread,setUnread] = useState(0);
  const [total,setTotal] = useState(0);
  const [offset,setOffset] = useState(0);
  const [hasMore,setHasMore] = useState(false);
  const [loading,setLoading] = useState(true);
  const [loadingMore,setLoadingMore] = useState(false);
  const [busyId,setBusyId] = useState("");
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError(""); setNotice("");
    try {
      const data = await apiRequest(`/notifications?limit=${PAGE_SIZE}&offset=0`);
      const rows = Array.isArray(data.notifications) ? data.notifications : [];
      setItems(rows);
      setUnread(Number(data.unreadCount)||0);
      setTotal(Number(data.total)||0);
      setOffset(rows.length);
      setHasMore(rows.length < (Number(data.total)||0));
    } catch(e) { setError(e.message || "Could not load your notifications."); }
    finally { setLoading(false); }
  },[]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true); setError("");
    try {
      const data = await apiRequest(`/notifications?limit=${PAGE_SIZE}&offset=${offset}`);
      const rows = Array.isArray(data.notifications) ? data.notifications : [];
      setItems(current => {
        const existing = new Set(current.map(item => item.id));
        return [...current, ...rows.filter(item => !existing.has(item.id))];
      });
      setUnread(Number(data.unreadCount)||0);
      setTotal(Number(data.total)||0);
      setOffset(value => value + rows.length);
      setHasMore(offset + rows.length < (Number(data.total)||0) && rows.length > 0);
    } catch(e) { setError(e.message || "Could not load older notifications."); }
    finally { setLoadingMore(false); }
  },[hasMore,loadingMore,offset]);

  useEffect(()=>{ if(status==="authenticated") load(); else if(status!=="loading") setLoading(false); },[status,load]);
  useEffect(()=>{ if(status!=="authenticated") return undefined; const refresh=()=>load(); window.addEventListener("gom:notifications-updated",refresh); return ()=>window.removeEventListener("gom:notifications-updated",refresh); },[status,load]);

  const visible = useMemo(()=>items.filter(item=>filter==="all"||item.category===filter),[items,filter]);

  async function markRead(item) {
    if(item.read_at) return;
    setBusyId(item.id); setError(""); setNotice("");
    try {
      await apiRequest(`/notifications/${encodeURIComponent(item.id)}/read`,{method:"PATCH",headers:await getCsrfHeaders()});
      setItems(current=>current.map(row=>row.id===item.id?{...row,read_at:new Date().toISOString()}:row));
      setUnread(value=>Math.max(0,value-1));
      notifyInboxChanged();
    } catch(e) { setError(e.message || "Could not update this notification."); }
    finally { setBusyId(""); }
  }

  async function markAllRead() {
    setBusyId("all"); setError(""); setNotice("");
    try {
      await apiRequest("/notifications/read-all",{method:"POST",headers:await getCsrfHeaders()});
      setItems(current=>current.map(row=>({...row,read_at:row.read_at||new Date().toISOString()})));
      setUnread(0); setNotice("All notifications marked as read."); notifyInboxChanged();
    } catch(e) { setError(e.message || "Could not mark notifications as read."); }
    finally { setBusyId(""); }
  }

  async function remove(item) {
    setBusyId(item.id); setError(""); setNotice("");
    try {
      await apiRequest(`/notifications/${encodeURIComponent(item.id)}`,{method:"DELETE",headers:await getCsrfHeaders()});
      setItems(current=>current.filter(row=>row.id!==item.id));
      setTotal(value=>Math.max(0,value-1));
      if(!item.read_at) setUnread(value=>Math.max(0,value-1));
      setNotice("Notification removed."); notifyInboxChanged();
    } catch(e) { setError(e.message || "Could not remove this notification."); }
    finally { setBusyId(""); }
  }

  function openItem(item) {
    if(!item.read_at) void markRead(item);
    const target = typeof item.target_path==="string" && item.target_path.startsWith("/") && !item.target_path.startsWith("//") ? item.target_path : "/";
    navigate?.(target);
  }

  if(status==="loading") return <main className="container py-5"><div className="text-center" role="status">Loading your account…</div></main>;
  if(status!=="authenticated") return <main className="container py-5"><div className="row justify-content-center"><div className="col-lg-7"><div className="card border-0 shadow-sm"><div className="card-body p-4"><h1 className="h3">Your notifications</h1><p className="text-secondary">Sign in to view your personal notification inbox.</p><button className="btn btn-success" onClick={()=>navigate?.("/login")}>Sign in</button></div></div></div></div></main>;

  return <main className="container py-5">
    <div className="row justify-content-center"><div className="col-xl-9">
      <div className="d-flex flex-wrap align-items-start justify-content-between gap-3 mb-4">
        <div><div className="small text-success fw-bold text-uppercase">Garden of Mercy Foundation</div><h1 className="h2 fw-bold mt-2 mb-1">Notification center</h1><p className="text-secondary mb-0">Important updates and activity connected to your foundation account.</p></div>
        <div className="d-flex gap-2"><button className="btn btn-outline-secondary btn-sm" onClick={()=>navigate?.("/notifications")}><i className="bi bi-gear me-1" aria-hidden="true"/>Settings</button><button className="btn btn-outline-success btn-sm" onClick={load} disabled={loading}><i className="bi bi-arrow-clockwise me-1" aria-hidden="true"/>Refresh</button></div>
      </div>
      <div className="row g-3 mb-4">
        <div className="col-6"><div className="card border-0 shadow-sm h-100"><div className="card-body"><div className="small text-secondary">Unread</div><div className="display-6 fw-semibold">{unread}</div></div></div></div>
        <div className="col-6"><div className="card border-0 shadow-sm h-100"><div className="card-body"><div className="small text-secondary">In your inbox</div><div className="display-6 fw-semibold">{total}</div></div></div></div>
      </div>
      {error&&<div className="alert alert-danger" role="alert">{error}</div>}
      {notice&&<div className="alert alert-success" role="status">{notice}</div>}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <label className="visually-hidden" htmlFor="gom-notification-filter">Filter notifications</label>
        <select id="gom-notification-filter" className="form-select form-select-sm" style={{maxWidth:260}} value={filter} onChange={e=>setFilter(e.target.value)}>{FILTERS.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
        <button className="btn btn-success btn-sm" disabled={!unread||busyId==="all"} onClick={markAllRead}>{busyId==="all"?"Updating…":"Mark all as read"}</button>
      </div>
      {loading?<div className="text-center py-5" role="status"><span className="spinner-border text-success" aria-hidden="true"/> <span className="visually-hidden">Loading notifications…</span></div>:
       visible.length===0?<div className="card border-0 bg-body-tertiary"><div className="card-body text-center py-5"><i className="bi bi-bell-slash display-5 text-secondary" aria-hidden="true"/><h2 className="h5 mt-3">You're all caught up</h2><p className="text-secondary mb-0">{items.length?"There are no notifications in this category.":"New foundation updates will appear here."}</p></div></div>:
       <div className="list-group shadow-sm">{visible.map(item=><article key={item.id} className={`list-group-item p-3 p-md-4 ${item.read_at?"":"border-start border-4 border-success"}`}>
        <div className="d-flex align-items-start gap-3">
          <span className={`rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0 ${item.read_at?"bg-body-secondary text-secondary":"bg-success-subtle text-success"}`} style={{width:42,height:42}}><i className={`bi ${item.category==="events"?"bi-calendar-event":item.category==="programs"?"bi-collection":item.category==="impact"?"bi-graph-up-arrow":item.category==="account"?"bi-person-check":"bi-bell"}`} aria-hidden="true"/></span>
          <div className="flex-grow-1 min-w-0">
            <div className="d-flex flex-wrap align-items-center gap-2"><h2 className="h6 fw-bold mb-0">{item.title}</h2>{!item.read_at&&<span className="badge text-bg-success">New</span>}<span className="badge text-bg-light border text-dark text-capitalize">{item.category}</span></div>
            <p className="mb-2 mt-2">{item.body}</p><time className="small text-secondary" dateTime={item.created_at}>{formatDate(item.created_at)}</time>
            <div className="d-flex flex-wrap gap-2 mt-3"><button className="btn btn-sm btn-success" onClick={()=>openItem(item)}>{item.target_path&&item.target_path!=="/"?"View update":"Open"} <i className="bi bi-arrow-right ms-1" aria-hidden="true"/></button>{!item.read_at&&<button className="btn btn-sm btn-outline-secondary" disabled={busyId===item.id} onClick={()=>markRead(item)}>Mark read</button>}<button className="btn btn-sm btn-link text-danger text-decoration-none" disabled={busyId===item.id} onClick={()=>remove(item)} aria-label={`Delete notification: ${item.title}`}>Delete</button></div>
          </div>
        </div>
       </article>)}</div>}
      {!loading&&hasMore&&<div className="text-center mt-3"><button className="btn btn-outline-success" onClick={loadMore} disabled={loadingMore}>{loadingMore?<><span className="spinner-border spinner-border-sm me-2" aria-hidden="true"/>Loading older notifications…</>:"Load older notifications"}</button></div>}
      {!loading&&items.length>0&&<p className="small text-secondary mt-3 mb-0">Showing {items.length} of {total} notifications. Push notification delivery is managed separately in <button className="btn btn-link btn-sm p-0 align-baseline" onClick={()=>navigate?.("/notifications")}>notification settings</button>.</p>}
    </div></div>
  </main>;
}
