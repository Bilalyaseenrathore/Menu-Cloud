import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Building2, ChevronLeft, ChevronRight, Copy, Plus, Search, Trash2 } from "lucide-react";
import { api, apiError } from "../lib/api";
import type { Restaurant, RestaurantList } from "../types";
import { Badge, Button, Card, Modal, Select, Skeleton, Spinner } from "../components/Ui";
import { useToast } from "../components/Toast";

export function RestaurantsPage() {
  const [items, setItems] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [reload, setReload] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<Restaurant | null>(null);
  const [deleting, setDeleting] = useState(false);
  const showToast = useToast();

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    const timer = window.setTimeout(() => {
      api.get<RestaurantList>("/restaurants", { params: {
        page, limit: 10, search: search || undefined, status: status === "ALL" ? undefined : status, sortBy, sortOrder,
      } }).then(({ data }) => {
        if (active) { setItems(data.items); setTotal(data.total); }
      }).catch((err) => { if (active) setError(apiError(err)); })
        .finally(() => { if (active) setLoading(false); });
    }, search ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [page, search, status, sortBy, sortOrder, reload]);

  async function copySlug(slug: string) {
    const value = `${window.location.origin}/menu/${slug}`;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const input = document.createElement("textarea");
        input.value = value; input.style.position = "fixed"; input.style.opacity = "0";
        document.body.appendChild(input); input.select();
        const copied = document.execCommand("copy"); input.remove();
        if (!copied) throw new Error("Clipboard access is unavailable");
      }
      showToast("Public menu link copied.", "success");
    } catch {
      showToast("Could not copy the public menu link.", "error");
    }
  }

  async function deleteRestaurant() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { data } = await api.delete<{ subscriptionsRetained: number }>(`/restaurants/${deleteTarget.id}`);
      const retained = data.subscriptionsRetained
        ? ` ${data.subscriptionsRetained} subscription record(s) were retained for audit history.`
        : "";
      showToast(`${deleteTarget.name} was deleted.${retained}`, "success");
      setDeleteTarget(null);
      setReload((value) => value + 1);
    } catch (err) {
      const message = apiError(err);
      showToast(message, "error");
      setError(message);
      setDeleteTarget(null);
    } finally { setDeleting(false); }
  }

  const pageCount = Math.max(1, Math.ceil(total / 10));
  const activeOnPage = items.filter((restaurant) => restaurant.status === "ACTIVE").length;
  const suspendedOnPage = items.filter((restaurant) => restaurant.status === "SUSPENDED").length;
  const plansOnPage = new Set(items.map((restaurant) => restaurant.subscriptions?.[0]?.planCode).filter(Boolean)).size;
  const statusFilters = [
    { value: "ALL", label: "All" },
    { value: "ACTIVE", label: "Active" },
    { value: "SUSPENDED", label: "Suspended" },
    { value: "ARCHIVED", label: "Archived" },
  ];

  return <div className="app-page restaurants-page">
    <div className="restaurants-heading page-heading mb-5 flex items-end justify-between gap-4"><div><p className="page-eyebrow text-sm font-medium text-slate-500">Property management</p><h1 className="page-title mt-1 text-2xl font-bold text-slate-900">Restaurants</h1><p className="mt-2 text-sm text-slate-500">Manage locations, public menu links, and account status.</p></div><div className="flex items-center gap-3"><span className="restaurant-total-pill"><Building2 size={15}/>{total} {total === 1 ? "location" : "locations"}</span><Link to="/restaurants/new"><Button><Plus className="h-4 w-4" />Add restaurant</Button></Link></div></div>
    {error && <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span>{error}</span><Button variant="secondary" className="h-8" onClick={() => setReload((value) => value + 1)}>Retry</Button></div>}
    <div className="restaurant-stats-grid" aria-label="Restaurant summary">
      <div className="restaurant-stat-card"><strong>{total}</strong><span>Total restaurants</span></div>
      <div className="restaurant-stat-card is-active"><strong>{activeOnPage}</strong><span>Active <small>on this page</small></span></div>
      <div className="restaurant-stat-card is-suspended"><strong>{suspendedOnPage}</strong><span>Suspended <small>on this page</small></span></div>
      <div className="restaurant-stat-card is-plans"><strong>{plansOnPage}</strong><span>Plans represented <small>on this page</small></span></div>
    </div>
    <Card className="overflow-hidden">
      <div className="restaurant-toolbar border-b border-slate-100 p-4">
        <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search by restaurant name or ID" className="h-11 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-sm outline-none transition focus:border-[#63866e] focus:ring-4 focus:ring-[#28523d]/[.08]" /></div>
        <div className="restaurant-status-filters" role="group" aria-label="Filter by restaurant status">{statusFilters.map((filter) => <button key={filter.value} type="button" aria-pressed={status === filter.value} className={`restaurant-status-filter ${status === filter.value ? "is-selected" : ""}`} onClick={() => { setStatus(filter.value); setPage(1); }}>{filter.label}</button>)}</div>
        <div className="w-full sm:w-48"><Select label="" value={`${sortBy}:${sortOrder}`} onChange={(event) => { const [field, direction] = event.target.value.split(":"); setSortBy(field); setSortOrder(direction); }} aria-label="Sort restaurants"><option value="createdAt:desc">Newest first</option><option value="createdAt:asc">Oldest first</option><option value="name:asc">Name A–Z</option><option value="name:desc">Name Z–A</option><option value="restaurantCode:asc">ID ascending</option></Select></div>
      </div>
      {loading ? <div className="restaurant-card-grid p-5">{Array.from({ length: 6 }, (_, i) => <Skeleton className="h-52" key={i} />)}</div> : items.length === 0 ? <div className="py-14 text-center"><Building2 className="mx-auto h-9 w-9 text-slate-300" /><p className="mt-3 font-semibold text-slate-700">No restaurants found</p><p className="mt-1 text-sm text-slate-500">{total ? "Try changing your search or filter." : "Create your first restaurant to get started."}</p></div> :
        <div className="restaurant-card-grid">{items.map((restaurant) => <article key={restaurant.id} className="restaurant-display-card">
          <div className="restaurant-display-top"><span className="restaurant-display-mark">{restaurant.name.trim().slice(0, 1).toUpperCase()}</span><Badge status={restaurant.status} /><button onClick={() => setDeleteTarget(restaurant)} className="restaurant-icon-action is-danger" aria-label={`Delete ${restaurant.name}`} title={`Delete ${restaurant.name}`}><Trash2 size={16}/></button></div>
          <Link to={`/restaurants/${restaurant.id}`} className="restaurant-display-name"><h2>{restaurant.name}</h2><span>{restaurant.restaurantCode}</span></Link>
          <div className="restaurant-display-fields"><div><span>Plan</span><strong>{restaurant.subscriptions?.[0]?.planCode || "Not configured"}</strong></div></div>
          <div className="restaurant-display-actions"><button onClick={() => void copySlug(restaurant.slug)} className="restaurant-icon-action" aria-label={`Copy menu link for ${restaurant.name}`} title="Copy public menu link"><Copy size={15}/></button><Link to={`/restaurants/${restaurant.id}`} className="restaurant-manage-link">Manage restaurant <ArrowUpRight size={15}/></Link></div>
        </article>)}</div>}
      {!loading && total > 0 && <div className="restaurant-pagination flex items-center justify-between border-t border-slate-100 px-5 py-3"><span className="text-xs text-slate-500">Showing {Math.min((page - 1) * 10 + 1, total)}–{Math.min(page * 10, total)} of {total}</span><div className="flex gap-2"><Button variant="secondary" className="h-8 px-2" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}><ChevronLeft className="h-4 w-4" />Previous</Button><Button variant="secondary" className="h-8 px-2" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} disabled={page >= pageCount}>Next<ChevronRight className="h-4 w-4" /></Button></div></div>}
    </Card>
    <Modal open={Boolean(deleteTarget)} title="Delete restaurant?" onClose={() => !deleting && setDeleteTarget(null)}>
      <p className="mb-5 text-sm text-slate-600">This permanently removes the restaurant and its menu files. Subscription records and audit history will be retained; subscription records will no longer link to the deleted restaurant. Its tenant account and users are not deleted.</p>
      <div className="flex justify-end gap-3"><Button variant="secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</Button><Button variant="danger" disabled={deleting} onClick={() => void deleteRestaurant()}>{deleting ? "Deleting…" : "Delete restaurant"}</Button></div>
    </Modal>
  </div>;
}
