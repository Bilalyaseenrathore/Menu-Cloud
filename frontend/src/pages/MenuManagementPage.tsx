import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowUpRight, Building2, Copy, Download, ExternalLink, FileText, ImagePlus, RefreshCw, Search, Trash2, UploadCloud } from "lucide-react";
import { api, apiError, assetUrl } from "../lib/api";
import type { MenuHistory, MenuVersion, Restaurant, RestaurantList } from "../types";
import { Badge, Button, Card, Modal, Select, Spinner } from "../components/Ui";
import { useToast } from "../components/Toast";
import { MenuFilePreview } from "../components/MenuFilePreview";

export function MenuManagementPage() {
  const [params] = useSearchParams();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [restaurantId, setRestaurantId] = useState(params.get("restaurant") || "");
  const [restaurantSearch, setRestaurantSearch] = useState("");
  const [current, setCurrent] = useState<MenuVersion | null>(null);
  const [previewVersion, setPreviewVersion] = useState<MenuVersion | null>(null);
  const [history, setHistory] = useState<MenuVersion[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const showToast = useToast();

  useEffect(() => {
    api.get<RestaurantList>("/restaurants", { params: { limit: 100 } })
      .then(({ data }) => setRestaurants(data.items)).catch((err) => setError(apiError(err)))
      .finally(() => setLoading(false));
  }, []);

  const selected = useMemo(() => restaurants.find((restaurant) => restaurant.id === restaurantId), [restaurants, restaurantId]);
  const matchingRestaurants = useMemo(() => {
    const query = restaurantSearch.trim().toLowerCase();
    if (!query) return restaurants;
    return restaurants.filter((restaurant) => `${restaurant.name} ${restaurant.restaurantCode} ${restaurant.slug}`.toLowerCase().includes(query));
  }, [restaurants, restaurantSearch]);

  async function loadMenu(id: string) {
    if (!id) return;
    setError(""); setLoading(true); setCurrent(null); setPreviewVersion(null); setHistory([]);
    try {
      const [currentResult, historyResult] = await Promise.allSettled([
        api.get<MenuVersion>(`/restaurants/${id}/menu`),
        api.get<MenuHistory>(`/restaurants/${id}/menu/versions`, { params: { page: 1, limit: 100 } }),
      ]);
      if (currentResult.status === "fulfilled") {
        setCurrent(currentResult.value.data);
        setPreviewVersion(currentResult.value.data);
      }
      if (historyResult.status === "fulfilled") setHistory(historyResult.value.data.items);
      if (currentResult.status === "rejected" && historyResult.status === "rejected") {
        const response = currentResult.reason?.response;
        if (response?.status !== 404) setError(apiError(currentResult.reason));
      }
    } finally { setLoading(false); }
  }

  useEffect(() => { if (restaurantId) loadMenu(restaurantId); }, [restaurantId]);

  function chooseFile(selectedFile?: File) {
    setError(""); setSuccess("");
    if (!selectedFile) return;
    const extension = selectedFile.name.split(".").pop()?.toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"].includes(selectedFile.type) &&
      !["jpg", "jpeg", "png", "webp", "pdf", "docx"].includes(extension || "")) {
      setFile(null); setPreview(""); setError("Choose a JPEG, PNG, WebP, PDF or DOCX file."); return;
    }
    if (selectedFile.size > 10 * 1024 * 1024) { setFile(null); setPreview(""); setError("Menu file must be 10 MB or smaller."); return; }
    setFile(selectedFile); setPreview(URL.createObjectURL(selectedFile));
  }

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  async function upload() {
    if (!restaurantId || !file) return;
    setUploading(true); setError(""); setSuccess("");
    const form = new FormData(); form.append("menu", file);
    try {
      const { data } = await api.post<MenuVersion>(`/restaurants/${restaurantId}/menu/versions`, form, {
        timeout: 120000,
        onUploadProgress: (event) => {
          if (event.total) setUploadProgress(Math.round((event.loaded / event.total) * 100));
        },
      });
      setSuccess(`Menu version ${data.versionNumber} uploaded successfully.`);
      showToast(`Menu version ${data.versionNumber} uploaded.`, "success");
      setFile(null); setPreview(""); setReplaceOpen(false); await loadMenu(restaurantId);
    } catch (err) { setError(apiError(err)); showToast(apiError(err), "error"); } finally { setUploading(false); setUploadProgress(0); }
  }

  async function copyPublicUrl() {
    if (!selected) return;
    const value = `${window.location.origin}/menu/${selected.slug}`;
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

  async function restoreVersion() {
    if (!selected || !previewVersion) return;
    setRestoring(true); setError("");
    try {
      const { data } = await api.post<MenuVersion>(`/restaurants/${restaurantId}/menu/versions/${previewVersion.id}/restore`);
      setSuccess(`Version ${previewVersion.versionNumber} restored as version ${data.versionNumber}.`);
      showToast("Previous menu restored as a new version.", "success");
      setRestoreOpen(false);
      await loadMenu(restaurantId);
    } catch (err) { setError(apiError(err)); showToast(apiError(err), "error"); }
    finally { setRestoring(false); }
  }

  async function deleteMenu() {
    if (!restaurantId) return;
    setDeleting(true); setError(""); setSuccess("");
    try {
      const { data } = await api.delete<{ versionsDeleted: number; filesDeleted: number }>(`/restaurants/${restaurantId}/menu`);
      setCurrent(null); setPreviewVersion(null); setHistory([]); setDeleteOpen(false);
      setSuccess(`Menu deleted. ${data.versionsDeleted} version(s) and ${data.filesDeleted} file(s) removed.`);
      showToast("Menu deleted successfully.", "success");
    } catch (err) {
      setError(apiError(err));
      showToast(apiError(err), "error");
    } finally { setDeleting(false); }
  }

  function downloadUrl(version: MenuVersion) {
    const url = new URL(assetUrl(version.imageUrl), window.location.origin);
    url.searchParams.set("download", "true");
    return url.toString();
  }

  function isImage(version: MenuVersion) {
    return version.contentType.startsWith("image/");
  }

  function getPreviewContentType(selectedFile: File) {
    if (selectedFile.type && !["application/octet-stream", "application/zip"].includes(selectedFile.type)) return selectedFile.type;
    const extension = selectedFile.name.split(".").pop()?.toLowerCase();
    if (extension === "pdf") return "application/pdf";
    if (extension === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    return selectedFile.type;
  }

  return <div className="app-page menu-management-page">
    <div className="page-heading mb-7"><p className="page-eyebrow text-sm font-medium text-slate-500">Digital menu library</p><h1 className="page-title mt-1 text-2xl font-bold text-slate-900">Menu management</h1><p className="mt-2 text-sm text-slate-500">Preview, publish, and manage restaurant menu versions.</p></div>
    {error && <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
    {success && <div role="status" className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">{success}</div>}
    <Card className="menu-restaurant-picker mb-6 p-5"><div className="grid items-end gap-5 lg:grid-cols-[minmax(260px,.8fr)_minmax(0,1.2fr)]"><Select label="Select restaurant" value={restaurantId} onChange={(event) => setRestaurantId(event.target.value)}><option value="">Choose a restaurant</option>{restaurants.map((restaurant) => <option key={restaurant.id} value={restaurant.id}>{restaurant.name} — {restaurant.restaurantCode}</option>)}</Select><div className="menu-selected-property">{selected ? <><div className="menu-property-identity"><span className="menu-property-mark">{selected.name.trim().slice(0,1).toUpperCase()}</span><div className="min-w-0"><span className="menu-property-label">Selected restaurant</span><strong className="block truncate">{selected.name}</strong></div><Badge status={selected.status}/></div><p className="menu-property-url">Public menu <span>/menu/{selected.slug}</span></p></> : <div className="menu-property-empty"><span className="menu-property-mark"><Building2 size={18}/></span><span><strong>Choose a restaurant</strong><small>Its menu and publishing history will appear here.</small></span></div>}</div></div></Card>
    {!restaurantId ? <Card className="menu-chooser-card overflow-hidden"><div className="menu-chooser-heading"><span className="menu-chooser-step">Step 1 · Choose a restaurant</span><h2>Select a restaurant to manage its menu</h2><p>Your menu preview, publishing link, and version history will open after selection.</p></div>
      <div className="menu-chooser-search"><Search size={16}/><input aria-label="Search restaurants" value={restaurantSearch} onChange={(event) => setRestaurantSearch(event.target.value)} placeholder="Search restaurants" /></div>
      {loading ? <div className="menu-chooser-loading"><Spinner label="Loading restaurants" /></div> : matchingRestaurants.length ? <div className="menu-chooser-grid">{matchingRestaurants.map((restaurant) => <button type="button" key={restaurant.id} onClick={() => setRestaurantId(restaurant.id)} className="menu-chooser-option">
        <span className="menu-chooser-mark">{restaurant.name.trim().slice(0,1).toUpperCase()}</span><span className="menu-chooser-copy"><strong>{restaurant.name}</strong><small>{restaurant.restaurantCode} · {restaurant.status === "SUSPENDED" ? "Suspended" : restaurant.status === "ARCHIVED" ? "Archived" : "Active"}</small></span><Badge status={restaurant.status}/>
      </button>)}</div> : <div className="menu-chooser-empty"><Building2 size={25}/><strong>{restaurants.length ? "No restaurants match your search" : "No restaurants available"}</strong><span>{restaurants.length ? "Try another name or restaurant ID." : "Create a restaurant before uploading a menu."}</span></div>}
    </Card> : loading ? <Spinner label="Loading menu" /> :
      <div className="menu-management-grid menu-static-layout grid gap-4">
        <Card className="menu-preview-panel overflow-hidden"><div className="menu-preview-heading"><div><span>Menu preview</span><p>{previewVersion?.originalFilename || "No menu uploaded yet"}{previewVersion ? ` · uploaded ${new Date(previewVersion.createdAt).toLocaleDateString()}` : ""}</p></div>{previewVersion && <div className="menu-preview-heading-actions">{selected && <a href={`${window.location.origin}/menu/${selected.slug}`} target="_blank" rel="noreferrer"><Button variant="secondary" className="h-8 px-3"><ExternalLink size={14}/>Open public menu</Button></a>}<a href={downloadUrl(previewVersion)}><Button className="h-8 px-3"><Download size={14}/>Download</Button></a></div>}</div>
          {previewVersion ? <div className="menu-static-current"><div className="menu-current-preview"><MenuFilePreview src={previewVersion.imageUrl} contentType={previewVersion.contentType} fileName={previewVersion.originalFilename} className="menu-static-preview" /></div><div className="menu-preview-actions">{previewVersion.id !== current?.id && <Button variant="secondary" onClick={() => setRestoreOpen(true)}>Restore this version</Button>}<Button variant="secondary" onClick={() => setReplaceOpen(true)}><RefreshCw className="h-4 w-4" />Replace menu</Button>{previewVersion.id === current?.id && <Button variant="danger" onClick={() => setDeleteOpen(true)}><Trash2 className="h-4 w-4" />Delete menu</Button>}</div></div> :
            <div className="menu-preview-empty"><ImagePlus className="mx-auto h-10 w-10 text-slate-300" /><p className="mt-3 font-semibold text-slate-700">No menu uploaded</p><p className="mt-1 text-sm text-slate-500">Upload a JPEG, PNG, WebP, PDF or DOCX file to publish this restaurant menu.</p><Button className="mt-5" onClick={() => setReplaceOpen(true)}><UploadCloud className="h-4 w-4" />Upload menu</Button></div>}
        </Card>
        <div className="menu-management-side">
          {selected && <Card className="menu-side-card"><div className="menu-side-heading"><div><h2>Public link</h2><p>Share this menu with your guests.</p></div><span className="menu-side-icon"><ExternalLink size={15}/></span></div><div className="menu-public-url"><span>/menu/{selected.slug}</span><button type="button" onClick={() => void copyPublicUrl()} aria-label="Copy public menu link"><Copy size={14}/>Copy</button></div><a className="menu-open-public" href={`${window.location.origin}/menu/${selected.slug}`} target="_blank" rel="noreferrer">Open public menu <ArrowUpRight size={14}/></a></Card>}
          <Card className="menu-side-card"><div className="menu-side-heading"><div><h2>Current version</h2><p>{current ? `Version ${current.versionNumber}` : "Menu not uploaded"}</p></div><span className="menu-side-icon is-live"><FileText size={15}/></span></div>{current ? <><div className="menu-live-meta"><Badge status="CURRENT"/><span>Uploaded {new Date(current.createdAt).toLocaleDateString()}</span></div><p className="menu-live-filename" title={current.originalFilename}>{current.originalFilename}</p></> : <p className="menu-side-empty">Upload a menu file to make it available at this restaurant’s public link.</p>}</Card>
          <Card className="menu-side-card menu-upload-card"><div className="menu-side-heading"><div><h2>Upload new version</h2><p>Keep the restaurant menu up to date.</p></div><span className="menu-side-icon"><UploadCloud size={15}/></span></div><button type="button" onClick={() => setReplaceOpen(true)} className="menu-upload-trigger"><UploadCloud size={17}/><span><strong>{current ? "Replace current menu" : "Choose a menu file"}</strong><small>JPEG, PNG, WebP, PDF or DOCX · up to 10 MB</small></span></button></Card>
          <Card className="menu-version-history overflow-hidden"><div className="menu-side-heading menu-versions-heading"><div><h2>Versions</h2><p>{history.length} {history.length === 1 ? "saved version" : "saved versions"}</p></div></div>{history.length === 0 ? <div className="menu-no-versions">No previous versions yet.</div> : <div className="menu-version-list">{history.map((version) => <button key={version.id} onClick={() => setPreviewVersion(version)} className={`menu-version-card ${previewVersion?.id === version.id ? "is-selected" : ""}`}>{isImage(version) ? <img src={assetUrl(version.imageUrl)} alt="" className="menu-version-image" /> : <span className="menu-version-file"><FileText className="h-6 w-6" /><span>{version.contentType === "application/pdf" ? "PDF" : "DOCX"}</span></span>}<div className="menu-version-copy"><div className="flex items-center justify-between gap-2"><p className="font-semibold text-slate-800">Version {version.versionNumber}</p>{current?.id === version.id && <Badge status="CURRENT" />}</div><p className="mt-1 truncate text-xs text-slate-500">{version.originalFilename}</p><p className="mt-1 text-xs text-slate-400">{new Date(version.createdAt).toLocaleString()}</p></div></button>)}</div>}</Card>
        </div>
      </div>}
    <Modal open={replaceOpen} title={current ? "Replace menu file" : "Upload menu file"} onClose={() => !uploading && setReplaceOpen(false)}>
      <div className="space-y-4"><div className="rounded-2xl border-2 border-dashed border-[#dfe7de] bg-[#fafbf9] p-5 text-center transition hover:border-[#a9c0a9]"><input id="menu-file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pdf,.docx" onChange={(event) => chooseFile(event.target.files?.[0])} className="block w-full text-sm text-slate-500 file:mr-4 file:rounded-xl file:border-0 file:bg-[#e9f0e8] file:px-4 file:py-2 file:text-sm file:font-bold file:text-[#315b41]" /><p className="mt-3 text-xs text-slate-500">JPEG, PNG, WebP, PDF or DOCX · Maximum 10 MB</p></div>{preview && file && <MenuFilePreview src={preview} contentType={getPreviewContentType(file)} fileName={file.name} className="max-h-64 w-full" />}{uploading && <div><div className="mb-1 flex justify-between text-xs font-medium text-slate-500"><span>Uploading menu file</span><span>{uploadProgress}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#315b41] transition-[width]" style={{ width: `${uploadProgress}%` }} /></div></div>}<div className="flex justify-end gap-3"><Button type="button" variant="secondary" onClick={() => setReplaceOpen(false)} disabled={uploading}>Cancel</Button><Button onClick={upload} disabled={!file || uploading}>{uploading ? "Uploading…" : current ? "Replace menu" : "Upload menu"}</Button></div></div>
    </Modal>
    <Modal open={restoreOpen} title="Restore previous menu?" onClose={() => !restoring && setRestoreOpen(false)}>
      <p className="mb-5 text-sm text-slate-600">This creates a new menu version using version {previewVersion?.versionNumber}. Existing versions remain unchanged.</p>
      <div className="flex justify-end gap-3"><Button variant="secondary" disabled={restoring} onClick={() => setRestoreOpen(false)}>Cancel</Button><Button disabled={restoring} onClick={() => void restoreVersion()}>{restoring ? "Restoring…" : "Restore as new version"}</Button></div>
    </Modal>
    <Modal open={deleteOpen} title="Delete this menu?" onClose={() => !deleting && setDeleteOpen(false)}>
      <p className="mb-5 text-sm text-slate-600">This permanently removes the menu and its version files. The restaurant and its subscriptions will remain.</p>
      <div className="flex justify-end gap-3"><Button variant="secondary" disabled={deleting} onClick={() => setDeleteOpen(false)}>Keep menu</Button><Button variant="danger" disabled={deleting} onClick={() => void deleteMenu()}>{deleting ? "Deleting…" : "Delete menu"}</Button></div>
    </Modal>
  </div>;
}
