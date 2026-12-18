import { useState } from "react";
import { Eye, EyeOff, Store } from "lucide-react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { apiError } from "../lib/api";
import { Button, Input } from "../components/Ui";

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

  return <div className="login-screen grid min-h-screen place-items-center p-5 sm:p-8 lg:justify-items-end lg:px-[8vw] lg:py-12">
    <header className="login-brand absolute left-5 top-5 z-10 flex items-center gap-3 rounded-2xl border border-white/20 bg-black/20 px-4 py-3 text-white shadow-lg backdrop-blur-md sm:left-8 sm:top-8">
      <div className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 bg-white/10 text-[#e9d293]"><Store className="h-5 w-5" /></div>
      <div><span className="block text-lg font-bold tracking-tight">Kashmir Menu</span><span className="mt-0.5 block text-[9px] font-semibold uppercase tracking-[.22em] text-white/65">Restaurant OS</span></div>
    </header>
    <main className="login-auth-panel flex w-full max-w-[410px] items-center justify-center rounded-[26px] border border-white/40 p-7 shadow-2xl backdrop-blur-xl sm:p-9">
      <form onSubmit={submit} className="login-form w-full">
        <span className="mb-3 block text-[10px] font-bold uppercase tracking-[.22em] text-[#55765c]">Administrator access</span><h2 className="font-serif text-3xl font-semibold tracking-[-.025em] text-slate-900 sm:text-[34px]">Welcome back</h2><p className="mt-2 text-sm leading-6 text-slate-500">Sign in to manage your restaurant network.</p>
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
