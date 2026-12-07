import { useEffect, useState } from "react";
import { ArrowLeft, Building2, CalendarDays, Copy, CreditCard, ExternalLink, Globe2, Pencil, Plus } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api, apiError } from "../lib/api";
import type { Restaurant, Subscription } from "../types";
import { Badge, Button, Card, Input, Modal, Select, Spinner } from "../components/Ui";
import { useToast } from "../components/Toast";

export function RestaurantDetailsPage() {
  const { id } = useParams();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editOpen, setEditOpen] = useState(false);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);
  const [subscriptionConfirm, setSubscriptionConfirm] = useState<{ subscription: Subscription; status: Subscription["status"] } | null>(null);
  const [name, setName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "SUSPENDED" | "ARCHIVED">("ACTIVE");
  const [planCode, setPlanCode] = useState("STANDARD");
  const [subscriptionStatus, setSubscriptionStatus] = useState<"TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "EXPIRED">("ACTIVE");
  const [slug, setSlug] = useState("");
  const [startsAt, setStartsAt] = useState(new Date().toISOString().slice(0, 10));
  const [endsAt, setEndsAt] = useState("");
  const showToast = useToast();

  async function load() {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const [{ data }, { data: subscriptionData }] = await Promise.all([
        api.get<Restaurant>(`/restaurants/${id}`),
        api.get<Subscription[]>(`/restaurants/${id}/subscriptions`),
      ]);
      setRestaurant(data); setSubscriptions(subscriptionData);
      setName(data.name); setSlug(data.slug); setContactEmail(data.contactEmail || ""); setStatus(data.status);
    } catch (err) { setError(apiError(err)); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [id]);

  async function updateRestaurant(event: React.FormEvent) {
    event.preventDefault(); setError(""); setSuccess("");
    const normalizedSlug = slug.trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug)) { setError("Use lowercase letters, numbers and single hyphens in the public slug."); return; }
    try {
      const { data: availability } = await api.get<{ available: boolean }>("/restaurants/slug-availability", { params: { slug: normalizedSlug, excludeId: id } });
      if (!availability.available) { setError("That public URL is already in use."); return; }
      const { data } = await api.patch(`/restaurants/${id}`, { name: name.trim(), slug: normalizedSlug, contactEmail: contactEmail || null, status });
      setRestaurant(data); setEditOpen(false); setSuccess("Restaurant details updated.");
    } catch (err) { setError(apiError(err)); }
  }

  async function createSubscription(event: React.FormEvent) {
    event.preventDefault(); setError(""); setSuccess("");
    if (!planCode.trim()) { setError("Plan name is required."); return; }
    if (endsAt && new Date(endsAt) <= new Date(startsAt)) { setError("End date must be after the start date."); return; }
    try {
      await api.post(`/restaurants/${id}/subscriptions`, { planCode: planCode.trim(), status: subscriptionStatus, startsAt: new Date(startsAt).toISOString(), endsAt: endsAt ? new Date(endsAt).toISOString() : null });
      setSubscriptionOpen(false); setSuccess("Subscription created."); await load();
    } catch (err) { setError(apiError(err)); }
  }

  async function updateSubscription(subscription: Subscription, statusValue: Subscription["status"]) {
    setError(""); setSuccess("");
    try {
      if (statusValue === "ACTIVE") {
        await api.post(`/restaurants/${id}/subscriptions`, {
          planCode: subscription.planCode,
          status: "ACTIVE",
          startsAt: new Date().toISOString(),
          endsAt: null,
        });
        setSuccess("A new subscription term has been created.");
      } else {
        await api.patch(`/restaurants/${id}/subscriptions/${subscription.id}`, { status: statusValue });
        setSuccess("Subscription canceled.");
      }
      await load();
    } catch (err) { setError(apiError(err)); }
  }

  async function copyLink() {
    if (!restaurant) return;
    const value = `${window.location.origin}/menu/${restaurant.slug}`;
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
    } catch { showToast("Could not copy the public menu link.", "error"); }
  }

  if (loading) return <div className="app-page"><Spinner label="Loading restaurant" /></div>;
  if (!restaurant) return <div className="app-page"><Card className="p-8 text-center"><p className="font-semibold text-slate-700">Restaurant unavailable</p><p className="mt-1 text-sm text-slate-500">{error || "The restaurant could not be loaded."}</p><Link to="/restaurants"><Button variant="secondary" className="mt-5">Back to restaurants</Button></Link></Card></div>;

  const current = subscriptions[0];
  const now = Date.now();
  const currentStatus = current && (current.status === "ACTIVE" || current.status === "TRIALING")
    ? new Date(current.startsAt).getTime() > now ? "SCHEDULED"
      : current.endsAt && new Date(current.endsAt).getTime() <= now ? "EXPIRED"
        : current.status
    : current?.status;
  const displayUrl = `${window.location.origin}/menu/${restaurant.slug}`;
  return <div className="app-page restaurant-details-page">
    <Link to="/restaurants" className="back-link mb-5 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Restaurants</Link>
    {error && <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    {success && <div role="status" className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{success}</div>}
    <section className="restaurant-detail-hero mb-6">
      <div className="restaurant-detail-identity"><div className="restaurant-detail-mark">{restaurant.name.trim().slice(0, 1).toUpperCase()}</div><div className="min-w-0"><p className="restaurant-detail-kicker">Restaurant profile <span>·</span> {restaurant.restaurantCode}</p><h1>{restaurant.name}</h1><div className="restaurant-detail-meta"><Badge status={restaurant.status}/><span className="restaurant-detail-slug">/{restaurant.slug}</span></div></div></div>
      <div className="restaurant-detail-actions"><Button variant="secondary" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" />Edit details</Button><Link to={`/menus?restaurant=${restaurant.id}`}><Button><Globe2 className="h-4 w-4" />Manage menu</Button></Link></div>
      <div className="restaurant-detail-highlights"><div><span className="detail-highlight-icon"><Building2 size={16}/></span><span><small>Restaurant ID</small><strong>{restaurant.restaurantCode}</strong></span></div><div><span className="detail-highlight-icon"><CreditCard size={16}/></span><span><small>Current plan</small><strong>{current?.planCode || "No subscription"}</strong></span></div><div><span className="detail-highlight-icon"><CalendarDays size={16}/></span><span><small>Subscription terms</small><strong>{subscriptions.length} {subscriptions.length === 1 ? "record" : "records"}</strong></span></div></div>
    </section>
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="restaurant-info-card p-5 sm:p-6">
        <div className="detail-card-heading"><span className="detail-heading-icon is-copper"><Building2 size={17}/></span><div><h2 className="font-bold text-slate-900">Restaurant information</h2><p>Public identity and contact details</p></div></div>
        <dl className="mt-5 grid gap-5 sm:grid-cols-2"><div><dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Status</dt><dd className="mt-2"><Badge status={restaurant.status} /></dd></div><div><dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Restaurant ID</dt><dd className="mt-2 text-sm font-semibold text-slate-700">{restaurant.restaurantCode}</dd></div><div><dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Slug</dt><dd className="mt-2 font-mono text-sm text-slate-700">/{restaurant.slug}</dd></div><div><dt className="text-xs font-bold uppercase tracking-wide text-slate-400">Contact email</dt><dd className="mt-2 text-sm text-slate-700">{restaurant.contactEmail || "Not provided"}</dd></div></dl>
        <div className="mt-6 rounded-xl border border-[#e2e8e1] bg-[#f7f9f6] p-4"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Public menu URL</p><div className="mt-2 flex items-center gap-2"><a href={displayUrl} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-semibold text-[#315b41]">{displayUrl}</a><button onClick={copyLink} className="rounded-lg p-2 text-slate-500 transition hover:bg-white" aria-label="Copy public menu URL"><Copy className="h-4 w-4" /></button><a href={displayUrl} target="_blank" rel="noreferrer" className="rounded-lg p-2 text-slate-500 transition hover:bg-white" aria-label="Open public menu"><ExternalLink className="h-4 w-4" /></a></div></div>
      </Card>
      <Card className="restaurant-subscription-card p-5 sm:p-6">
        <div className="detail-card-heading"><span className="detail-heading-icon is-green"><CreditCard size={17}/></span><div><h2 className="font-bold text-slate-900">Subscription</h2><p>Current plan and service period</p></div><Button variant="secondary" className="ml-auto h-9 px-3" onClick={() => setSubscriptionOpen(true)}><Plus className="h-4 w-4" />New</Button></div>
        {current ? <div className="mt-5"><div className="flex items-center justify-between"><Badge status={currentStatus || current.status} /><span className="text-sm font-bold text-slate-800">{current.planCode}</span></div><dl className="mt-5 space-y-3 text-sm"><div className="flex justify-between"><dt className="text-slate-500">Starts</dt><dd className="font-medium">{new Date(current.startsAt).toLocaleDateString()}</dd></div><div className="flex justify-between"><dt className="text-slate-500">Ends</dt><dd className="font-medium">{current.endsAt ? new Date(current.endsAt).toLocaleDateString() : "No end date"}</dd></div></dl><div className="mt-5 flex gap-2">{currentStatus === "ACTIVE" || currentStatus === "TRIALING" ? <Button variant="danger" className="flex-1" onClick={() => setSubscriptionConfirm({ subscription: current, status: "CANCELED" })}>Cancel</Button> : <Button variant="secondary" className="flex-1" onClick={() => setSubscriptionConfirm({ subscription: current, status: "ACTIVE" })}>Start new term</Button>}</div></div> : <div className="py-10 text-center"><p className="font-semibold text-slate-700">No subscription</p><p className="mt-1 text-sm text-slate-500">Create one to enable the public display.</p></div>}
      </Card>
    </div>
    {subscriptions.length > 1 && <Card className="mt-6 p-5"><h2 className="mb-4 font-bold">Subscription history</h2><div className="space-y-2">{subscriptions.map((subscription) => <div key={subscription.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-100 p-3"><div><p className="text-sm font-semibold">{subscription.planCode}</p><p className="text-xs text-slate-500">{new Date(subscription.createdAt).toLocaleString()}</p></div><Badge status={subscription.status} /></div>)}</div></Card>}
    <Modal open={editOpen} title="Edit restaurant" onClose={() => setEditOpen(false)}><form onSubmit={updateRestaurant} className="space-y-4"><Input label="Restaurant name" value={name} onChange={(event) => setName(event.target.value)} /><Input label="Public URL slug" value={slug} onChange={(event) => setSlug(event.target.value.toLowerCase().trim())} hint={`Public menu: /menu/${slug}`} /><Input label="Contact email" type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} /><Select label="Restaurant status" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="ARCHIVED">Archived</option></Select><div className="flex justify-end gap-3 pt-2"><Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button><Button type="submit">Save changes</Button></div></form></Modal>
    <Modal open={subscriptionOpen} title="Create subscription" onClose={() => setSubscriptionOpen(false)}><form onSubmit={createSubscription} className="space-y-4"><Input label="Plan code" value={planCode} onChange={(event) => setPlanCode(event.target.value)} /><Select label="Status" value={subscriptionStatus} onChange={(event) => setSubscriptionStatus(event.target.value as typeof subscriptionStatus)}><option value="TRIALING">Trialing</option><option value="ACTIVE">Active</option><option value="PAST_DUE">Past due</option><option value="CANCELED">Canceled</option><option value="EXPIRED">Expired</option></Select><Input label="Start date" type="date" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} /><Input label="End date" type="date" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} /><div className="flex justify-end gap-3 pt-2"><Button type="button" variant="secondary" onClick={() => setSubscriptionOpen(false)}>Cancel</Button><Button type="submit">Create subscription</Button></div></form></Modal>
    <Modal open={Boolean(subscriptionConfirm)} title={subscriptionConfirm?.status === "CANCELED" ? "Cancel subscription?" : "Activate subscription?"} onClose={() => setSubscriptionConfirm(null)}>
      <p className="mb-5 text-sm text-slate-600">{subscriptionConfirm?.status === "CANCELED" ? "The public menu display will become unavailable until an eligible subscription is restored." : "This subscription will become eligible based on its effective dates."}</p>
      <div className="flex justify-end gap-3"><Button variant="secondary" onClick={() => setSubscriptionConfirm(null)}>Keep unchanged</Button><Button variant={subscriptionConfirm?.status === "CANCELED" ? "danger" : "primary"} onClick={() => { if (subscriptionConfirm) void updateSubscription(subscriptionConfirm.subscription, subscriptionConfirm.status); setSubscriptionConfirm(null); }}>{subscriptionConfirm?.status === "CANCELED" ? "Cancel subscription" : "Activate"}</Button></div>
    </Modal>
  </div>;
}
