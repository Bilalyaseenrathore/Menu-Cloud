import { LoaderCircle, X } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({ children, variant = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const variants = {
    primary: "bg-[#28523d] text-white hover:bg-[#1e4331] border-[#28523d] shadow-[0_2px_5px_rgba(30,67,49,.18)] hover:shadow-[0_4px_12px_rgba(30,67,49,.2)]",
    secondary: "bg-white text-slate-700 hover:bg-[#f8faf8] border-slate-200 shadow-[0_1px_2px_rgba(16,24,40,.04)]",
    danger: "bg-red-600 text-white hover:bg-red-700 border-red-600 shadow-[0_2px_5px_rgba(185,28,28,.16)]",
    ghost: "bg-transparent text-slate-600 hover:bg-slate-100 border-transparent",
  };
  return <button {...props} className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a7baaa] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}>{children}</button>;
}

export function Input({ label, error, hint, className = "", ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string; hint?: string }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</span><input {...props} className={`h-11 w-full rounded-xl border bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#63866e] focus:ring-4 focus:ring-[#28523d]/[.08] ${error ? "border-red-400" : "border-slate-200"} ${className}`} />{hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}{error && <span className="mt-1.5 block text-xs font-medium text-red-600">{error}</span>}</label>;
}

export function Select({ label, error, children, className = "", ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">{label}</span><select {...props} className={`h-11 w-full rounded-xl border bg-white px-3.5 text-sm outline-none transition focus:border-[#63866e] focus:ring-4 focus:ring-[#28523d]/[.08] ${error ? "border-red-400" : "border-slate-200"} ${className}`}>{children}</select>{error && <span className="mt-1.5 block text-xs font-medium text-red-600">{error}</span>}</label>;
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`ui-card rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_8px_rgba(16,24,40,.045)] ${className}`}>{children}</section>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div className="flex min-h-44 items-center justify-center gap-2 text-sm font-medium text-slate-500"><LoaderCircle className="h-5 w-5 animate-spin text-[#42684e]" />{label}</div>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-xl bg-[#e9ede8] ${className}`} aria-hidden="true" />;
}

export function Badge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    ACTIVE: "bg-emerald-50 text-emerald-800 ring-emerald-700/15",
    TRIALING: "bg-sky-50 text-sky-700 ring-sky-600/20",
    SUSPENDED: "bg-amber-50 text-amber-700 ring-amber-600/20",
    PAST_DUE: "bg-orange-50 text-orange-700 ring-orange-600/20",
    CANCELED: "bg-slate-100 text-slate-600 ring-slate-500/20",
    EXPIRED: "bg-red-50 text-red-700 ring-red-600/20",
    ARCHIVED: "bg-slate-100 text-slate-600 ring-slate-500/20",
    SCHEDULED: "bg-[#f4f0e3] text-[#8c7138] ring-[#b69855]/20",
  };
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ring-1 ring-inset ${styles[status] || "bg-slate-100 text-slate-600 ring-slate-500/20"}`}>{status}</span>;
}

export function Modal({ open, title, children, onClose }: { open: boolean; title: string; children: ReactNode; onClose: () => void }) {
  if (!open) return null;
  return <div className="ui-modal-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#17241d]/55 p-4 backdrop-blur-[3px]" role="dialog" aria-modal="true" aria-label={title}>
    <div className="ui-modal-panel w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_28px_90px_rgba(10,24,15,.28)]">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="font-bold tracking-tight text-slate-900">{title}</h2><button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close dialog"><X className="h-5 w-5" /></button></div>
      <div className="p-5">{children}</div>
    </div>
  </div>;
}
