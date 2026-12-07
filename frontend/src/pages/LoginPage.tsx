import { useState } from "react";
import { Eye, EyeOff, Store } from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { apiError } from "../lib/api";
import { Button, Input } from "../components/Ui";
import { ThemeToggle } from "../components/ThemeToggle";

export function LoginPage() {
  const { token, admin, ready, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  if (!ready && token) return <div className="login-screen grid min-h-screen place-items-center text-sm text-slate-500"><div className="rounded-2xl border border-[#e2e8e1] bg-white px-8 py-7 shadow-xl">Verifying administrator session…</div></div>;
  if (token && admin?.role === "SUPER_ADMIN") return <Navigate to="/dashboard" replace />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!email.trim() || !password) { setError("Enter your email and password."); return; }
    setLoading(true);
    try { await login(email.trim(), password); navigate("/dashboard", { replace: true }); }
    catch (err) { setError(apiError(err, "Unable to sign in.")); }
    finally { setLoading(false); }
  }

  return <div className="login-screen grid min-h-screen lg:grid-cols-2">
    <div className="login-story-panel relative flex min-h-[190px] overflow-hidden p-5 text-white sm:min-h-[220px] sm:p-8 lg:min-h-screen lg:flex-col lg:justify-between lg:p-12 xl:p-16">
      <div className="relative z-10 flex w-full items-start justify-between gap-4 lg:items-center">
        <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 bg-white/10 text-[#e9d293] sm:h-11 sm:w-11"><Store /></div><div><span className="block text-lg font-bold tracking-tight sm:text-xl">MenuCloud</span><span className="mt-0.5 block text-[9px] font-semibold uppercase tracking-[.22em] text-white/55">Restaurant OS</span></div></div>
        <span className="mt-2 text-[9px] font-semibold uppercase tracking-[.18em] text-[#dfc77f] lg:hidden">Made for hospitality</span>
      </div>
      <div className="absolute right-5 top-16 z-20 lg:right-8 lg:top-8"><ThemeToggle /></div>
      <div className="login-story-content relative z-10 hidden items-center gap-7 lg:flex">
        <div className="max-w-xl flex-1"><p className="mb-5 text-[10px] font-bold uppercase tracking-[0.28em] text-[#dfc77f]">Digital restaurant operations</p><h1 className="max-w-[560px] font-serif text-5xl font-medium leading-[1.12] tracking-[-.035em] xl:text-6xl">Every menu, ready to serve.</h1><p className="mt-6 max-w-lg text-base leading-7 text-white/65">Manage restaurants, subscriptions and menu updates from one considered workspace.</p><div className="mt-10 flex items-center gap-3 text-xs font-medium text-white/55"><span className="h-px w-10 bg-[#d0b96f]/60"/>Designed for hospitality teams</div></div>
        <div className="login-illustration relative hidden h-[330px] w-[250px] shrink-0 xl:block" aria-hidden="true">
          <div className="login-illustration-glow absolute inset-5 rounded-full" />
          <div className="login-plate absolute left-7 top-8 grid h-48 w-48 place-items-center rounded-full border border-[#e4d39e]/50 bg-[#f5f0df]/[.08] shadow-[0_24px_60px_rgba(0,0,0,.18)]"><div className="grid h-36 w-36 place-items-center rounded-full border border-[#e4d39e]/45 bg-[#f7f2e3]/[.08]"><div className="grid h-24 w-24 place-items-center rounded-full border border-[#e4d39e]/35 bg-[radial-gradient(circle_at_35%_30%,#d8bd76,#9d7144_65%,#6e4c32)] text-[#fff3d0]"><Store className="h-9 w-9" /></div></div></div>
          <div className="absolute bottom-7 left-0 rounded-2xl border border-white/15 bg-[#f7f4e9]/10 px-4 py-3 shadow-xl backdrop-blur"><span className="block text-[9px] uppercase tracking-[.2em] text-white/55">Today’s special</span><span className="mt-1 block font-serif text-lg text-[#f1dfaa]">Made to delight</span></div>
          <div className="absolute right-0 top-2 grid h-12 w-12 place-items-center rounded-2xl border border-white/15 bg-white/10 text-[#e6d49b]">✦</div>
        </div>
      </div>
      <p className="relative z-10 hidden text-xs text-white/40 lg:block">© {new Date().getFullYear()} MenuCloud</p>
    </div>
    <main className="login-auth-panel flex items-center justify-center px-6 py-12 sm:px-10">
      <form onSubmit={submit} className="login-form w-full max-w-md">
        <span className="mb-3 hidden text-[10px] font-bold uppercase tracking-[.22em] text-[#55765c] lg:block">Administrator access</span><h2 className="font-serif text-3xl font-semibold tracking-[-.025em] text-slate-900 sm:text-[34px]">Welcome back</h2><p className="mt-2 text-sm leading-6 text-slate-500">Sign in to manage your restaurant network.</p>
        {error && <div role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div>}
        <div className="mt-8 space-y-5">
          <Input label="Email address" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="admin@company.com" autoComplete="email" />
          <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">Password</span><div className="relative"><input type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" autoComplete="current-password" className="h-11 w-full rounded-xl border border-slate-200 px-3.5 pr-11 text-sm outline-none transition focus:border-[#63866e] focus:ring-4 focus:ring-[#28523d]/[.08]" /><button type="button" onClick={() => setShowPassword((value) => !value)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></label>
        </div>
        <Button type="submit" className="mt-7 h-12 w-full" disabled={loading}>{loading ? "Signing in…" : "Sign in"}</Button>
        <p className="mt-7 text-center text-xs text-slate-400">Secure access for authorized administrators</p>
      </form>
    </main>
  </div>;
}
