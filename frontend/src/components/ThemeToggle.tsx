import { Moon, Sun } from "lucide-react";
import { useTheme } from "./ThemeContext";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return <button type="button" onClick={toggleTheme} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} className={`theme-toggle inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${className}`}>
    {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    <span className="hidden sm:inline">{theme === "dark" ? "Light mode" : "Dark mode"}</span>
  </button>;
}
