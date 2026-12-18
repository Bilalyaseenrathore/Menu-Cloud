import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Download, FileText, Maximize, Minimize, Printer, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, LoaderCircle, AlertTriangle } from "lucide-react";
import { assetUrl } from "../lib/api";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

interface MenuFilePreviewProps {
  src: string;
  contentType: string;
  fileName: string;
  className?: string;
}

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function ViewerButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="grid h-9 w-9 place-items-center rounded-lg text-[#536157] transition duration-200 hover:bg-[#edf0e9] hover:text-[#20382c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b7a16f] disabled:cursor-not-allowed disabled:opacity-35">{children}</button>;
}

export function MenuFilePreview({ src, contentType, fileName, className = "" }: MenuFilePreviewProps) {
  const resolvedSrc = assetUrl(src);
  const compact = className.includes("max-h-64");
  const previewClassName = compact ? className.replace("max-h-64", "") : className;
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasesRef = useRef<HTMLDivElement>(null);
  const [docError, setDocError] = useState("");
  const [pdfError, setPdfError] = useState("");
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pageCount, setPageCount] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (contentType !== DOCX) return;
    let active = true;
    setDocError("");
    void fetch(resolvedSrc).then(async response => {
      if (!response.ok) throw new Error("Could not download document");
      const blob = await response.blob();
      if (active && frameRef.current) {
        const { renderAsync } = await import("docx-preview");
        await renderAsync(blob, frameRef.current, undefined, { className: "menu-docx", breakPages: true, ignoreLastRenderedPageBreak: false });
      }
    }).catch(() => { if (active) setDocError("This document could not be previewed. Download it to view the file."); });
    return () => { active = false; frameRef.current?.replaceChildren(); };
  }, [contentType, resolvedSrc]);

  useEffect(() => {
    if (contentType !== "application/pdf") return;
    let active = true;
    let loadingTask: ReturnType<typeof import("pdfjs-dist").getDocument> | undefined;
    setPdfLoading(true); setPdfError(""); setPageCount(0); setPage(1); setZoom(1);
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        const response = await fetch(resolvedSrc);
        if (!response.ok) throw new Error("Could not load this menu");
        const bytes = await response.arrayBuffer();
        loadingTask = pdfjs.getDocument({ data: bytes });
        const pdf = await loadingTask.promise;
        if (!active) { await pdf.destroy(); return; }
        setPageCount(pdf.numPages);
        const container = canvasesRef.current;
        if (!container) return;
        container.replaceChildren();
        for (let number = 1; number <= pdf.numPages; number++) {
          const pdfPage = await pdf.getPage(number);
          if (!active) return;
          const base = pdfPage.getViewport({ scale: 1 });
          const canvas = document.createElement("canvas");
          canvas.dataset.page = String(number);
          canvas.className = "menu-pdf-canvas block h-auto max-w-full rounded-sm bg-white shadow-[0_10px_36px_rgba(15,23,42,.18)]";
          canvas.style.width = `${Math.min(900, Math.max(240, container.clientWidth - 48))}px`;
          const ratio = Math.min(2, window.devicePixelRatio || 1);
          const viewport = pdfPage.getViewport({ scale: Math.min(900, Math.max(240, container.clientWidth - 48)) / base.width * ratio });
          canvas.width = viewport.width; canvas.height = viewport.height;
          const context = canvas.getContext("2d");
          if (context) await pdfPage.render({ canvasContext: context, viewport }).promise;
          container.append(canvas);
          await pdfPage.cleanup();
          if (number === 1 && active) setPdfLoading(false);
        }
        if (active) setPdfLoading(false);
      } catch {
        if (active) { setPdfError("We couldn't display this PDF. You can still download the original menu."); setPdfLoading(false); }
      }
    })();
    return () => { active = false; void loadingTask?.destroy?.(); };
  }, [contentType, resolvedSrc]);

  useEffect(() => {
    if (!fullscreen) return;
    const onChange = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [fullscreen]);

  const download = useCallback(() => {
    const link = document.createElement("a"); link.href = `${resolvedSrc}${resolvedSrc.includes("?") ? "&" : "?"}download=true`; link.download = fileName; link.click();
  }, [fileName, resolvedSrc]);

  const print = useCallback(async () => {
    if (contentType === "application/pdf") {
      const popup = window.open("", "_blank");
      if (!popup) return;
      popup.document.write("<!doctype html><html><head><title>Print menu</title><style>@page{margin:0}body{margin:0}img{display:block;width:100%;height:auto;page-break-after:always}img:last-child{page-break-after:auto}</style></head><body></body></html>");
      const pdfjs = await import("pdfjs-dist");
      const response = await fetch(resolvedSrc);
      const pdf = await pdfjs.getDocument({ data: await response.arrayBuffer() }).promise;
      for (let n = 1; n <= pdf.numPages; n++) {
        const p = await pdf.getPage(n); const viewport = p.getViewport({ scale: 1.5 });
        const canvas = popup.document.createElement("canvas"); canvas.width = viewport.width; canvas.height = viewport.height;
        await p.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
        const img = popup.document.createElement("img"); img.src = canvas.toDataURL("image/png"); popup.document.body.append(img);
      }
      popup.document.close(); window.setTimeout(() => { popup.focus(); popup.print(); }, 500);
    } else {
      const popup = window.open(resolvedSrc, "_blank"); popup?.addEventListener("load", () => popup.print(), { once: true });
    }
  }, [contentType, resolvedSrc]);

  const toggleFullscreen = async () => {
    if (!frameRef.current) return;
    if (document.fullscreenElement) await document.exitFullscreen();
    else await frameRef.current.requestFullscreen();
  };

  useEffect(() => {
    if (contentType !== "application/pdf" || !canvasesRef.current) return;
    const root = canvasesRef.current;
    root.style.setProperty("--menu-zoom", String(zoom));
    root.querySelectorAll<HTMLCanvasElement>("canvas").forEach(canvas => { canvas.style.width = `${Math.min(900, Math.max(240, root.clientWidth - 48)) * zoom}px`; });
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) setPage(Number((entry.target as HTMLCanvasElement).dataset.page));
    }, { root, threshold: .55 });
    root.querySelectorAll("canvas").forEach(canvas => observer.observe(canvas));
    return () => observer.disconnect();
  }, [contentType, zoom, pageCount]);

  const goToPage = (next: number) => {
    const target = canvasesRef.current?.querySelector(`[data-page="${clamp(next, 1, pageCount)}"]`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" }); setPage(clamp(next, 1, pageCount));
  };

  if (contentType === "application/pdf") return <section ref={frameRef} aria-label="Restaurant menu PDF viewer" className={`menu-viewer flex w-full flex-col overflow-hidden rounded-2xl border border-[#ded9cd] bg-[#fffefa] shadow-[0_26px_75px_rgba(50,45,34,.16)] ${compact && !fullscreen ? "min-h-[264px] max-h-64 rounded-xl shadow-[0_6px_18px_rgba(50,45,34,.1)]" : "min-h-[min(78vh,900px)]"} ${fullscreen ? "h-screen rounded-none" : ""} ${previewClassName}`}>
    <div className="flex min-h-[60px] flex-wrap items-center justify-between gap-2 border-b border-[#e9e4da] bg-[#fffefa] px-3 py-2 sm:px-5">
      <div className="flex items-center gap-2 text-sm font-semibold text-[#2d4035]"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#eef0e9] text-[#455e4b]"><FileText size={17}/></span><span className="max-w-[min(48vw,340px)] truncate">{fileName}</span></div>
      <div className="menu-viewer-controls flex min-w-0 items-center gap-1">
        <ViewerButton label="Previous page" disabled={page <= 1} onClick={() => goToPage(page - 1)}><ChevronLeft size={18}/></ViewerButton>
        <span className="min-w-[72px] text-center text-xs tabular-nums text-[#72776e]">{pageCount ? `${page} / ${pageCount}` : "— / —"}</span>
        <ViewerButton label="Next page" disabled={pageCount === 0 || page >= pageCount} onClick={() => goToPage(page + 1)}><ChevronRight size={18}/></ViewerButton>
        <span className="mx-1 h-6 w-px bg-slate-200"/>
        <ViewerButton label="Zoom out" disabled={zoom <= .65} onClick={() => setZoom(value => clamp(value - .15, .65, 1.8))}><ZoomOut size={17}/></ViewerButton>
        <span className="w-10 text-center text-xs tabular-nums text-[#72776e]">{Math.round(zoom * 100)}%</span>
        <ViewerButton label="Zoom in" disabled={zoom >= 1.8} onClick={() => setZoom(value => clamp(value + .15, .65, 1.8))}><ZoomIn size={17}/></ViewerButton>
        <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block"/>
        <ViewerButton label="Print menu" onClick={() => void print()}><Printer size={17}/></ViewerButton>
        <ViewerButton label={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={() => void toggleFullscreen()}>{fullscreen ? <Minimize size={17}/> : <Maximize size={17}/>}</ViewerButton>
        <button type="button" onClick={download} className="ml-1 flex h-9 items-center gap-2 rounded-lg bg-[#293e32] px-3 text-xs font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3c5745] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b7a16f] focus-visible:ring-offset-2"><Download size={15}/><span className="hidden sm:inline">Download</span></button>
      </div>
    </div>
    <div className="relative min-h-0 flex-1 bg-[#efede7]">
      <div ref={canvasesRef} className={`menu-pdf-pages flex h-full ${compact ? "max-h-[200px] gap-3 px-2 py-3" : "max-h-[calc(100vh-160px)] gap-6 px-3 py-6 sm:px-8"} flex-col items-center overflow-auto overscroll-contain`} />
      {pdfLoading && <div className="absolute inset-0 grid place-items-center bg-[#efede7]/90"><div className="text-center text-[#6f756b]"><LoaderCircle size={28} className="mx-auto animate-spin text-[#54705a]"/><p className="mt-3 text-sm font-medium">Preparing your menu…</p></div></div>}
      {pdfError && <div role="alert" className="absolute inset-0 grid place-items-center p-6"><div className="max-w-sm text-center text-[#646c63]"><AlertTriangle className="mx-auto text-[#a4864f]"/><p className="mt-3 text-sm">{pdfError}</p><button onClick={download} className="mt-4 rounded-lg bg-[#293e32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#3c5745]">Download PDF</button></div></div>}
    </div>
  </section>;

  if (contentType === DOCX) return <section className={`w-full overflow-hidden rounded-2xl border border-[#ded9cd] bg-[#fffefa] shadow-[0_26px_75px_rgba(50,45,34,.16)] ${className}`}>
    <div className="flex min-h-[60px] items-center justify-between gap-2 border-b border-[#e9e4da] px-4"><div className="flex items-center gap-2 truncate text-sm font-semibold text-[#2d4035]"><FileText className="shrink-0 text-[#526e57]" size={18}/><span className="truncate">{fileName}</span></div><button onClick={download} className="flex h-9 shrink-0 items-center gap-2 rounded-lg bg-[#293e32] px-3 text-xs font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3c5745] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b7a16f] focus-visible:ring-offset-2"><Download size={15}/>Download</button></div>
    <div className={`menu-docx-scroll ${compact ? "max-h-[190px] p-2" : "max-h-[78vh] p-3 sm:p-8"} overflow-auto bg-[#efede7]`}>{docError && <p role="alert" className="mx-auto mb-3 max-w-2xl rounded-xl border border-red-100 bg-white p-4 text-sm text-red-700">{docError}</p>}<div ref={frameRef} className="mx-auto max-w-full"/></div>
  </section>;

  if (["image/jpeg", "image/png", "image/webp"].includes(contentType)) return <section className={`w-full overflow-hidden rounded-2xl border border-[#ded9cd] bg-[#fffefa] shadow-[0_26px_75px_rgba(50,45,34,.16)] ${className}`}><div className="flex min-h-[60px] items-center justify-between gap-2 border-b border-[#e9e4da] px-4"><span className="truncate text-sm font-semibold text-[#2d4035]">{fileName}</span><button onClick={download} className="flex h-9 items-center gap-2 rounded-lg bg-[#293e32] px-3 text-xs font-semibold text-white shadow-sm transition duration-200 hover:bg-[#3c5745] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b7a16f] focus-visible:ring-offset-2"><Download size={15}/>Download</button></div><div className={`grid ${compact ? "min-h-[190px] p-2" : "min-h-[50vh] p-3 sm:p-6"} place-items-center bg-[#efede7]`}><img src={resolvedSrc} alt={`${fileName} menu`} className={`${compact ? "max-h-[170px]" : "max-h-[78vh]"} max-w-full rounded-sm object-contain shadow-[0_18px_45px_rgba(50,45,34,.2)]`}/></div></section>;

  return <section className="grid min-h-[50vh] place-items-center rounded-2xl border border-[#ded9cd] bg-[#fffefa] p-8 text-center shadow-[0_26px_75px_rgba(50,45,34,.16)]"><div><FileText size={36} className="mx-auto text-[#526e57]"/><p className="mt-3 text-sm text-[#646c63]">Preview unavailable for this file type.</p><button onClick={download} className="mt-4 rounded-lg bg-[#293e32] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#3c5745]">Download menu</button></div></section>;
}
