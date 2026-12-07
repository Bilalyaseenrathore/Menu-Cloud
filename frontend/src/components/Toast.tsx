import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";

type ToastTone = "success" | "error" | "info";
interface ToastItem { id: number; message: string; tone: ToastTone }
interface ToastContextValue { showToast: (message: string, tone?: ToastTone) => void }

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const showToast = useCallback((message: string, tone: ToastTone = "info") => {
    const id = Date.now() + Math.random();
    setToasts((items) => [...items, { id, message, tone }]);
    window.setTimeout(() => setToasts((items) => items.filter((item) => item.id !== id)), 4000);
  }, []);
  const value = useMemo(() => ({ showToast }), [showToast]);
  return <ToastContext.Provider value={value}>{children}<div className="fixed right-4 top-4 z-[70] flex w-[min(380px,calc(100vw-32px))] flex-col gap-2" aria-live="polite">
    {toasts.map((toast) => {
      const Icon = toast.tone === "success" ? CheckCircle2 : toast.tone === "error" ? CircleAlert : Info;
      const style = toast.tone === "success" ? "border-emerald-200 text-emerald-800" : toast.tone === "error" ? "border-red-200 text-red-800" : "border-slate-200 text-slate-800";
      const iconStyle = toast.tone === "success" ? "text-emerald-600" : toast.tone === "error" ? "text-red-600" : "text-[#56715c]";
      return <div key={toast.id} role={toast.tone === "error" ? "alert" : "status"} className={`flex items-center gap-3 rounded-2xl border bg-white/95 p-3.5 text-sm font-medium shadow-[0_16px_45px_rgba(22,39,27,.16)] backdrop-blur ${style}`}><Icon className={`h-5 w-5 shrink-0 ${iconStyle}`} /><span className="flex-1">{toast.message}</span><button onClick={() => setToasts((items) => items.filter((item) => item.id !== toast.id))} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100" aria-label="Dismiss notification"><X className="h-4 w-4" /></button></div>;
    })}
  </div></ToastContext.Provider>;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context.showToast;
}
