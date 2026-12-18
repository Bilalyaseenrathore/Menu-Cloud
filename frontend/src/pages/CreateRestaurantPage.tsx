import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { api, apiError } from "../lib/api";
import { Button, Card, Input } from "../components/Ui";

export function CreateRestaurantPage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [slugStatus, setSlugStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");

  const candidateSlug = (slug || name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).trim();

  async function checkSlug() {
    if (!candidateSlug) { setSlugStatus("idle"); return; }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(candidateSlug)) { setSlugStatus("taken"); return; }
    setSlugStatus("checking");
    try {
      const { data } = await api.get<{ available: boolean }>("/restaurants/slug-availability", { params: { slug: candidateSlug } });
      setSlugStatus(data.available ? "available" : "taken");
    } catch (err) {
      setSlugStatus("idle");
      setError(apiError(err, "Could not check slug availability."));
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (name.trim().length < 2) { setError("Restaurant name must be at least 2 characters."); return; }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(candidateSlug)) { setError("Use lowercase letters, numbers and single hyphens in the public slug."); return; }
    setLoading(true);
    try {
      const { data: availability } = await api.get<{ available: boolean }>("/restaurants/slug-availability", { params: { slug: candidateSlug } });
      if (!availability.available) { setSlugStatus("taken"); setError("That public URL is already in use. Choose another slug."); return; }
      const { data } = await api.post("/restaurants", { name: name.trim(), slug: candidateSlug, contactEmail: email || null });
      navigate(`/restaurants/${data.id}`);
    } catch (err) { setError(apiError(err)); } finally { setLoading(false); }
  }

  return <div className="app-page form-page mx-auto max-w-2xl">
    <Link to="/restaurants" className="back-link mb-5 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4" />Restaurants</Link>
    <div className="page-heading mb-6"><p className="page-eyebrow text-sm font-medium text-slate-500">New property</p><h1 className="page-title mt-1 text-2xl font-bold text-slate-900">Add restaurant</h1></div>
    <Card className="form-card p-5 sm:p-7">
      {error && <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</div>}
      <form onSubmit={submit} className="space-y-5">
        <Input label="Restaurant name" value={name} onChange={(event) => { setName(event.target.value); if (!slug) setSlugStatus("idle"); }} placeholder="e.g. The Garden Bistro" required />
        <Input label="Public URL slug" value={slug} onChange={(event) => { setSlug(event.target.value.toLowerCase().trim()); setSlugStatus("idle"); }} onBlur={() => void checkSlug()} placeholder="the-garden-bistro" hint={`Preview: /menu/${candidateSlug || "your-restaurant"}`} />
        {slugStatus !== "idle" && <p className={`-mt-4 text-xs font-medium ${slugStatus === "taken" ? "text-red-600" : slugStatus === "available" ? "text-emerald-700" : "text-slate-500"}`}>{slugStatus === "checking" ? "Checking URL availability…" : slugStatus === "available" ? "This public URL is available." : "This public URL is unavailable or invalid."}</p>}
        <Input label="Contact email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="manager@restaurant.com" />
        <p className="-mt-3 text-xs text-slate-500">Leave slug blank to create one from the restaurant name.</p>
        <div className="form-actions flex justify-end gap-3 border-t border-slate-100 pt-5"><Link to="/restaurants"><Button type="button" variant="secondary">Cancel</Button></Link><Button type="submit" disabled={loading}>{loading ? "Creating…" : "Create restaurant"}</Button></div>
      </form>
    </Card>
  </div>;
}
