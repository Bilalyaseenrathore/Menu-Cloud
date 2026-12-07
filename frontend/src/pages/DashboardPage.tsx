import { useEffect, useState } from "react";
import { Activity, ArrowUpRight, Building2, CheckCircle2, Clock3, Image, PauseCircle, Plus, TriangleAlert, UploadCloud } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../components/ThemeContext";
import { api, apiError } from "../lib/api";
import type { ActivityLog, MenuSummary, RestaurantSummary } from "../types";
import { Button, Card, Skeleton } from "../components/Ui";

interface ActivityEntry extends ActivityLog {
  restaurantName: string;
}

export function DashboardPage() {
  const { admin } = useAuth();
  const { theme } = useTheme();
  const [summary, setSummary] = useState<RestaurantSummary | null>(null);
  const [menuSummary, setMenuSummary] = useState<MenuSummary | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      const results = await Promise.allSettled([
        api.get<RestaurantSummary>("/restaurants/summary"),
        api.get<MenuSummary>("/menus/summary"),
        api.get<{ items: ActivityLog[] }>("/restaurants/activity"),
        api.get<{ items: ActivityLog[] }>("/menus/activity"),
      ]);
      if (!active) return;
      if (results[0].status === "fulfilled") setSummary(results[0].value.data);
      if (results[1].status === "fulfilled") setMenuSummary(results[1].value.data);
      const restaurantActivity = results[2].status === "fulfilled" ? results[2].value.data.items : [];
      const menuActivity = results[3].status === "fulfilled" ? results[3].value.data.items : [];
      const restaurants = results[0].status === "fulfilled" ? results[0].value.data.recentRestaurants : [];
      const names = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant.name]));
      const recentActivity: ActivityLog[] = restaurantActivity.length || menuActivity.length
        ? [...restaurantActivity, ...menuActivity]
        : restaurants.map((restaurant): ActivityLog => ({
          id: restaurant.id,
          actorAdminId: "",
          action: "restaurant.record.changed",
          entityId: restaurant.id,
          restaurantId: restaurant.id,
          createdAt: restaurant.updatedAt,
          details: { name: restaurant.name },
        }));
      setActivity(recentActivity
        .map((item) => ({
          ...item,
          restaurantName: names.get(
            (typeof item.details?.restaurantId === "string" ? item.details.restaurantId : undefined) ||
            item.restaurantId ||
            item.entityId ||
            "",
          ) ||
            (typeof item.details?.name === "string" ? item.details.name : "Restaurant"),
        }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 8));
      const failures = results.filter((result) => result.status === "rejected");
      if (failures.length) setError(apiError((failures[0] as PromiseRejectedResult).reason, "Some dashboard data is unavailable."));
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [reload]);

  const stats = [
    { label: "Total restaurants", value: summary?.restaurants.total, icon: Building2, tone: "is-orange" },
    { label: "Active restaurants", value: summary?.restaurants.active, icon: CheckCircle2, tone: "is-green" },
    { label: "Inactive restaurants", value: summary?.restaurants.inactive, icon: PauseCircle, tone: "is-coral" },
    { label: "Total menus", value: menuSummary?.totalMenus, icon: Image, tone: "is-blue" },
    { label: "Restaurants with menus", value: menuSummary?.restaurantsWithMenus, icon: Image, tone: "is-purple" },
    { label: "Restaurants without menus", value: summary && menuSummary ? Math.max(0, summary.restaurants.total - menuSummary.restaurantsWithMenus) : undefined, icon: Image, tone: "is-neutral" },
  ];

  const activeShare = summary?.restaurants.total
    ? Math.round(summary.restaurants.active / summary.restaurants.total * 100)
    : 0;
  const activityDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const nextDate = new Date(date);
    nextDate.setDate(date.getDate() + 1);
    const count = activity.filter((entry) => {
      const created = new Date(entry.createdAt);
      return created >= date && created < nextDate;
    }).length;
    return { label: date.toLocaleDateString(undefined, { weekday: "short" }), count };
  });
  const maxActivity = Math.max(1, ...activityDays.map(({ count }) => count));

  return <div className="app-page dashboard-page">
    <section className="dashboard-hero mb-4"><div className="dashboard-hero-copy"><p className="dashboard-hero-date">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p><h1>Welcome back, {admin?.displayName?.trim().split(/\s+/)[0] || "Admin"}</h1><p>{summary ? `Your network has ${summary.restaurants.total} restaurants, ${summary.restaurants.active} active.` : "Your live restaurant network overview is ready."}</p></div><div className="dashboard-hero-actions"><Link to="/menus"><Button variant="secondary" className="dashboard-hero-secondary"><UploadCloud className="h-4 w-4" />Manage menus</Button></Link><Link to="/restaurants/new"><Button className="dashboard-hero-primary"><Plus className="h-4 w-4" />Add restaurant</Button></Link></div></section>
    {error && <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800"><span>{error}</span><Button variant="secondary" className="h-8" onClick={() => { setLoading(true); setReload((value) => value + 1); }}>Retry</Button></div>}
    {!loading && (summary?.restaurants.inactive || 0) > 0 && <div className="dashboard-attention mb-3"><TriangleAlert size={14}/><span><strong>{summary?.restaurants.inactive} inactive {summary?.restaurants.inactive === 1 ? "restaurant" : "restaurants"}</strong> may need a status review.</span><Link to="/restaurants">Review <ArrowUpRight size={12}/></Link></div>}
    <div className="dashboard-stats grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map(({ label, value, icon: Icon, tone }) => <Card key={label} className="stat-card p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-slate-500">{label}</p>{loading ? <Skeleton className="mt-3 h-8 w-14" /> : <p className="mt-2 text-[28px] font-bold tracking-tight text-slate-900">{value ?? "—"}</p>}</div><div className={`stat-icon grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="h-[18px] w-[18px]" /></div></div><div className="stat-foot mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-[10px] font-medium text-slate-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Live account data</div></Card>)}
    </div>
    <div className="dashboard-panels mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(280px,.75fr)]">
      <Card className="dashboard-chart-card p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div><p className="panel-kicker">Network pulse</p><h2 className="mt-1 font-bold text-slate-900">Recent activity</h2><p className="mt-1 text-xs text-slate-500">Recorded restaurant and menu updates · last 7 days</p></div><span className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[10px] font-semibold text-slate-500">7 days</span></div>
        <div className="activity-chart mt-7" role="img" aria-label={`Daily activity for the last seven days: ${activityDays.map((day) => `${day.label} ${day.count}`).join(", ")}`}>{activityDays.map((day) => <div className="activity-chart-column" key={day.label}><span className="activity-chart-value">{day.count || ""}</span><div className="activity-chart-track"><div className="activity-chart-bar" style={{ height: `${day.count ? Math.max(8, day.count / maxActivity * 100) : 0}%` }} /></div><span className="activity-chart-label">{day.label}</span></div>)}</div>
        {!loading && !activity.some((entry) => new Date(entry.createdAt).getTime() >= Date.now() - 7 * 86400000) && <p className="mt-2 text-center text-xs text-slate-500">No recorded changes during this period.</p>}
      </Card>
      <Card className="dashboard-chart-card p-5 sm:p-6"><div><p className="panel-kicker">Portfolio health</p><h2 className="mt-1 font-bold text-slate-900">Restaurant status</h2><p className="mt-1 text-xs text-slate-500">Current availability across your network</p></div>
        {loading ? <div className="grid min-h-48 place-items-center"><Skeleton className="h-36 w-36 rounded-full" /></div> : summary ? <div className="status-chart-layout mt-5"><div className="status-donut" style={{ background: `conic-gradient(#c94d16 0 ${activeShare}%, ${theme === "dark" ? "#3b3835" : "#e8ded3"} ${activeShare}% 100%)` }}><div className="status-donut-center"><strong>{activeShare}%</strong><span>active</span></div></div><div className="status-legend"><div><span className="status-dot is-active" /><span>Active</span><strong>{summary.restaurants.active}</strong></div><div><span className="status-dot is-inactive" /><span>Inactive</span><strong>{summary.restaurants.inactive}</strong></div><div className="legend-total"><span>Total restaurants</span><strong>{summary.restaurants.total}</strong></div></div></div> : <p className="mt-8 text-sm text-slate-500">Restaurant status is unavailable.</p>}
      </Card>
    </div>
    <div className="dashboard-lower mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,.8fr)]">
      <Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><p className="panel-kicker">Recently added</p><h2 className="mt-1 font-bold text-slate-900">Restaurants</h2></div><Link to="/restaurants" className="flex items-center gap-1 text-xs font-semibold text-[#db815c] hover:text-[#f19a71]">View all <ArrowUpRight size={14}/></Link></div>
        {loading ? <div className="space-y-3 p-5">{Array.from({ length: 3 }, (_, i) => <Skeleton className="h-12" key={i} />)}</div> : summary?.recentRestaurants.length ? <div className="recent-restaurant-list">{summary.recentRestaurants.slice(0, 5).map((restaurant) => <Link to={`/restaurants/${restaurant.id}`} key={restaurant.id} className="recent-restaurant-row"><span className="restaurant-monogram">{restaurant.name.slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1"><strong className="block truncate">{restaurant.name}</strong><small>/{restaurant.slug}</small></span><span className={`restaurant-status ${restaurant.status === "ACTIVE" ? "is-live" : "is-paused"}`}>{restaurant.status.toLowerCase()}</span><ArrowUpRight className="ml-2 h-4 w-4 text-slate-400" /></Link>)}</div> : <div className="px-6 py-12 text-center"><Building2 className="mx-auto h-8 w-8 text-slate-400"/><p className="mt-3 font-semibold text-slate-700">No restaurants yet</p><Link to="/restaurants/new"><Button className="mt-4"><Plus className="h-4 w-4"/>Add restaurant</Button></Link></div>}
      </Card>
      <Card className="overflow-hidden"><div className="border-b border-slate-100 px-5 py-4"><p className="panel-kicker">Latest events</p><h2 className="mt-1 font-bold text-slate-900">Activity feed</h2></div>
        {loading ? <div className="space-y-4 p-5">{Array.from({ length: 4 }, (_, i) => <div key={i} className="flex gap-3"><Skeleton className="h-8 w-8 rounded-lg"/><div className="flex-1"><Skeleton className="h-4 w-2/3"/><Skeleton className="mt-2 h-3 w-1/3"/></div></div>)}</div> : activity.length ? <div className="activity-feed">{activity.slice(0, 5).map((entry) => <div key={entry.id} className="activity-feed-row"><span className="activity-icon"><Activity size={15}/></span><span className="min-w-0 flex-1"><strong className="block truncate">{entry.action.replaceAll(".", " ")}</strong><small className="block truncate">{entry.restaurantName}</small></span><span className="activity-time"><Clock3 size={12}/>{new Date(entry.createdAt).toLocaleDateString()}</span></div>)}</div> : <div className="px-5 py-10 text-center text-sm text-slate-500">No recent activity recorded.</div>}
      </Card>
    </div>
    <Card className="subscription-overview mt-5 p-5 sm:p-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="panel-kicker">Account coverage</p><h2 className="mt-1 font-bold text-slate-900">Subscription status</h2><p className="mt-1 text-xs text-slate-500">Current counts across all records</p></div><span className="text-xs text-slate-500">{summary?.subscriptions.total ?? "—"} total records</span></div>
      {loading ? <div className="mt-5 grid gap-4 sm:grid-cols-3"><Skeleton className="h-16"/><Skeleton className="h-16"/><Skeleton className="h-16"/></div> : summary ? <div className="mt-5 grid gap-3 sm:grid-cols-3">{[{ label: "Active and in term", value: summary.subscriptions.active, style: "is-active" }, { label: "Inactive", value: summary.subscriptions.inactive, style: "is-inactive" }, { label: "Expired", value: summary.subscriptions.expired, style: "is-expired" }].map((item) => <div key={item.label} className="subscription-metric"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500">{item.label}</span><strong className="text-lg text-slate-900">{item.value}</strong></div><div className="subscription-track"><span className={item.style} style={{ width: `${summary.subscriptions.total ? Math.min(100, item.value / summary.subscriptions.total * 100) : 0}%` }}/></div></div>)}</div> : <div className="mt-5 text-sm text-slate-500"><TriangleAlert className="mr-1 inline h-3.5 w-3.5"/>Subscription summary is unavailable.</div>}
    </Card>
  </div>;
}
