import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Building2, LayoutDashboard, LogOut, Menu as MenuIcon, Store, UserRound, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { Modal, Button } from "./Ui";
import { ThemeToggle } from "./ThemeToggle";

const links = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/restaurants", label: "Restaurants", icon: Building2 },
  { to: "/menus", label: "Menus", icon: Store },
  { to: "/profile", label: "Account", icon: UserRound },
];

export function Layout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const { admin, logout } = useAuth();
  const navigate = useNavigate();

  async function confirmLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const sidebar = <aside className="app-sidebar flex h-full w-64 flex-col text-slate-300">
    <div className="flex h-19 items-center gap-3 border-b border-white/[.07] px-6">
      <div className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/10 text-[#e4c786] shadow-inner"><Store className="h-5 w-5" /></div>
      <div><span className="block text-[17px] font-bold tracking-tight text-white">Kashmir Menu</span><span className="mt-0.5 block text-[9px] font-semibold uppercase tracking-[.22em] text-white/45">Restaurant OS</span></div>
    </div>
    <div className="px-5 pb-2 pt-7 text-[9px] font-bold uppercase tracking-[.2em] text-white/35">Workspace</div>
    <nav className="flex-1 space-y-1 px-3 py-2">
      {links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} onClick={() => setMobileOpen(false)} className={({ isActive }) => `app-nav-link group relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition duration-200 ${isActive ? "bg-white/12 font-semibold text-white shadow-sm" : "text-slate-300/80 hover:bg-white/6 hover:text-white"}`}><Icon className="h-4.5 w-4.5 opacity-75 transition group-hover:opacity-100" />{label}</NavLink>)}
    </nav>
    <div className="border-t border-white/8 p-3">
      <div className="mb-2 flex min-w-0 items-center gap-3 rounded-xl px-3 py-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-sm font-bold text-[#f0d99f]">{admin?.email?.slice(0, 1).toUpperCase()}</div><div className="min-w-0"><p className="truncate text-[10px] font-medium text-slate-400">Signed in as</p><p className="truncate text-xs font-semibold text-white">{admin?.email}</p></div></div>
      <button onClick={() => setLogoutOpen(true)} className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-300/80 transition hover:bg-white/6 hover:text-white"><LogOut className="h-4.5 w-4.5" />Sign out</button>
    </div>
  </aside>;

  return <div className="app-shell min-h-screen">
    <div className="hidden h-screen fixed inset-y-0 left-0 lg:block">{sidebar}</div>
    {mobileOpen && <div className="fixed inset-0 z-40 lg:hidden"><button className="absolute inset-0 bg-slate-950/40" onClick={() => setMobileOpen(false)} aria-label="Close navigation" /><div className="absolute inset-y-0 left-0 shadow-2xl"><button onClick={() => setMobileOpen(false)} className="absolute right-3 top-5 z-10 rounded-md p-1 text-slate-400" aria-label="Close navigation"><X /></button>{sidebar}</div></div>}
    <div className="lg:pl-64">
      <header className="app-topbar sticky top-0 z-30 flex h-17 items-center justify-between gap-3 border-b px-3 backdrop-blur-xl sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3"><button onClick={() => setMobileOpen(true)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-600 transition hover:bg-slate-100 lg:hidden" aria-label="Open navigation"><MenuIcon className="h-5 w-5" /></button><div className="hidden min-w-0 sm:block"><p className="truncate text-[9px] font-bold uppercase tracking-[.2em] text-[#8b958c]">Kashmir Menu workspace</p><p className="mt-0.5 text-sm font-semibold text-[#26382d]">Restaurant operations</p></div><div className="min-w-0 sm:hidden"><p className="truncate text-sm font-bold tracking-tight text-[#26382d]">Kashmir Menu</p><p className="truncate text-[9px] font-semibold uppercase tracking-[.12em] text-[#8b958c]">Restaurant workspace</p></div></div>
        <div className="ml-auto flex items-center gap-3"><ThemeToggle /><span className="hidden text-sm font-medium text-slate-500 sm:block">{admin?.email}</span><div className="grid h-9 w-9 place-items-center rounded-full border border-[#d9e2d9] bg-[#edf2eb] text-sm font-bold text-[#31563c]">{admin?.email?.slice(0, 1).toUpperCase()}</div></div>
      </header>
      <main className="app-main px-4 py-6 sm:px-6 sm:py-7 lg:px-8 lg:py-9"><div className="mx-auto max-w-375"><Outlet /></div></main>
    </div>
    <Modal open={logoutOpen} title="Sign out?" onClose={() => setLogoutOpen(false)}><p className="mb-5 text-sm text-slate-600">You will need to sign in again to access the administrator dashboard.</p><div className="flex justify-end gap-3"><Button variant="secondary" onClick={() => setLogoutOpen(false)}>Cancel</Button><Button variant="danger" onClick={confirmLogout}>Sign out</Button></div></Modal>
  </div>;
}
