import { Fingerprint, Mail, Palette, ShieldCheck, UserRound } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { Card } from "../components/Ui";
import { ThemeToggle } from "../components/ThemeToggle";
import { useTheme } from "../components/ThemeContext";

function roleLabel(role?: string) {
  if (role === "SUPER_ADMIN") return "Super administrator";
  if (role === "OWNER") return "Owner";
  if (role === "TEAM_MEMBER") return "Team member";
  return "Administrator";
}

export function ProfilePage() {
  const { admin } = useAuth();
  const { theme } = useTheme();
  const name = admin?.displayName?.trim() || "Kashmir Menu administrator";
  const initial = name.trim().slice(0, 1).toUpperCase() || "A";

  return <div className="app-page profile-page">
    <div className="page-heading profile-page-heading mb-5">
      <p className="page-eyebrow text-sm font-medium text-slate-500">Account settings</p>
      <h1 className="page-title mt-1 text-2xl font-bold text-slate-900">Administrator profile</h1>
    </div>

    <Card className="profile-identity-card">
      <div className="profile-avatar">{initial}</div>
      <div className="profile-identity-copy">
        <div className="profile-identity-title"><h2>{name}</h2><span>{roleLabel(admin?.role)}</span></div>
        <p><Mail size={13}/>{admin?.email || "No email available"}</p>
      </div>
      <div className="profile-identity-role"><ShieldCheck size={15}/>{roleLabel(admin?.role)}</div>
    </Card>

    <div className="profile-content-grid">
      <Card className="profile-section-card">
        <div className="profile-section-heading"><span className="profile-section-icon"><UserRound size={16}/></span><div><h2>Account details</h2><p>Administrator identity associated with this workspace.</p></div></div>
        <dl className="profile-details-list">
          <div><dt>Full name</dt><dd>{name}</dd></div>
          <div><dt>Role</dt><dd>{roleLabel(admin?.role)}</dd></div>
          <div className="profile-detail-wide"><dt>Email address</dt><dd>{admin?.email || "No email available"}</dd></div>
          <div className="profile-detail-wide"><dt>Administrator ID</dt><dd className="profile-id-value"><Fingerprint size={14}/><span>{admin?.id || "Unavailable"}</span></dd></div>
        </dl>
      </Card>

      <div className="profile-side-sections">
        <Card className="profile-section-card profile-preference-card">
          <div className="profile-section-heading"><span className="profile-section-icon is-preference"><Palette size={16}/></span><div><h2>Preferences</h2><p>Choose how Kashmir Menu looks for you.</p></div></div>
          <div className="profile-preference-row"><div><strong>Appearance</strong><span>Theme applies across the dashboard.</span></div><ThemeToggle className="profile-theme-toggle" /></div>
          <div className="profile-theme-state"><span className={`profile-theme-dot ${theme}`}/>{theme === "dark" ? "Dark theme is active" : "Light theme is active"}<span>· saved automatically</span></div>
        </Card>

        <Card className="profile-section-card profile-security-card">
          <div className="profile-section-heading"><span className="profile-section-icon is-security"><ShieldCheck size={16}/></span><div><h2>Sign-in account</h2><p>Current administrator session identity.</p></div></div>
          <div className="profile-session-summary"><span className="profile-session-indicator"/><div><strong>Signed in</strong><span>{admin?.email || "Administrator account"}</span></div></div>
        </Card>
      </div>
    </div>
  </div>;
}
