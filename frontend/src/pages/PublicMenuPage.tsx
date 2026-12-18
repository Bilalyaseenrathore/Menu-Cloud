import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ImageOff, LoaderCircle, UtensilsCrossed } from "lucide-react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { API_BASE_URL } from "../lib/api";
import type { PublicMenu } from "../types";
import { MenuFilePreview } from "../components/MenuFilePreview";
import { ThemeToggle } from "../components/ThemeToggle";

type DisplayState = "loading" | "ready" | "no-menu" | "unavailable" | "not-found" | "network";

export function PublicMenuPage() {
  const { slug } = useParams();
  const [state, setState] = useState<DisplayState>("loading");
  const [menu, setMenu] = useState<PublicMenu | null>(null);
  const [networkMessage, setNetworkMessage] = useState("");
  const timerRef = useRef<number | null>(null);
  const versionRef = useRef("");

  useEffect(() => {
    let active = true;
    let inFlight = false;
    async function poll(initial = false) {
      if (inFlight) return;
      inFlight = true;
      try {
        const { data } = await axios.get<PublicMenu>(`/public/menus/${encodeURIComponent(slug || "")}`, { baseURL: API_BASE_URL, timeout: 8000, headers: { "Cache-Control": "no-cache" } });
        if (!active) return;
        const nextVersion = data.currentVersion.id;
        if (initial || versionRef.current !== nextVersion) { setMenu(data); versionRef.current = nextVersion; }
        setState("ready"); setNetworkMessage("");
      } catch (error) {
        if (!active) return;
        if (axios.isAxiosError(error)) {
          const status = error.response?.status; const code = error.response?.data?.error?.code;
          if (status === 403 || code === "DISPLAY_UNAVAILABLE") { setMenu(null); setState("unavailable"); }
          else if (status === 404 && code === "MENU_NOT_FOUND") { setMenu(null); setState("no-menu"); }
          else if (status === 404) { setMenu(null); setState("not-found"); }
          else { setNetworkMessage("A connection issue interrupted the menu. We’ll retry automatically."); setState(versionRef.current ? "ready" : "network"); }
        } else { setNetworkMessage("A connection issue interrupted the menu. We’ll retry automatically."); setState(versionRef.current ? "ready" : "network"); }
      } finally { inFlight = false; }
    }
    setState("loading"); setMenu(null); versionRef.current = "";
    void poll(true); timerRef.current = window.setInterval(() => void poll(false), 5000);
    return () => { active = false; if (timerRef.current) window.clearInterval(timerRef.current); };
  }, [slug]);

  const messageState = state === "unavailable" || state === "no-menu" || state === "not-found" || state === "network";
  const restaurantMark = menu?.restaurant.name?.trim().charAt(0).toLocaleUpperCase() || "R";
  return <main className="public-menu min-h-screen text-slate-900">
    <header className="public-menu-header relative z-10 border-b border-[#e9e3d8] bg-[#fffdf8]/90 backdrop-blur-xl">
      <div className="mx-auto flex min-h-[82px] max-w-7xl items-center justify-between gap-3 px-3 sm:gap-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-3.5">
          <div aria-hidden="true" className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full border border-[#d6c39a] bg-[#263c31] font-serif text-[22px] font-semibold text-[#f1d89e] shadow-[0_4px_12px_rgba(38,60,49,.2)] after:absolute after:inset-[4px] after:rounded-full after:border after:border-[#f1d89e]/35">{restaurantMark}</div>
          <div className="min-w-0"><p className="truncate font-serif text-lg font-semibold tracking-[-.02em] text-[#26392f] sm:text-xl">{menu?.restaurant.name || "Restaurant Menu"}</p><p className="mt-1 text-[9px] font-semibold uppercase tracking-[.24em] text-[#9a8460]">Restaurant · Public menu</p></div>
        </div>
        <div className="public-menu-actions flex shrink-0 items-center gap-2">{state === "ready" && <div className="public-menu-current flex items-center gap-2 rounded-full border border-[#e5eadf] bg-white/70 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[#4a7255]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#5b9a69]"/>CURRENT MENU</div>}<ThemeToggle /></div>
      </div>
    </header>
    <div className="public-menu-backdrop pointer-events-none fixed inset-x-0 top-[82px] bottom-0" aria-hidden="true"/>
    {state === "loading" && <div className="relative grid min-h-[calc(100vh-82px)] place-items-center px-6"><div className="animate-[fade-up_.45s_ease-out_both] text-center"><div className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-[#e7dfce] bg-white/80 text-[#987c4d] shadow-sm"><LoaderCircle className="animate-spin" size={25}/></div><p className="mt-5 font-serif text-xl text-[#35453b]">Setting your table</p><p className="mt-2 text-sm text-[#89887f]">Your menu is on its way</p></div></div>}
    {menu && (state === "ready" || state === "network") && <section className="relative mx-auto w-full max-w-[1260px] px-3 pb-12 pt-8 sm:px-6 sm:pt-12 lg:px-10">
      <div className="mb-6 text-center animate-[fade-up_.5s_ease-out_both]"><div className="mb-3 flex items-center justify-center gap-2 text-[10px] font-bold uppercase tracking-[.3em] text-[#a0895d]"><span className="h-px w-7 bg-[#d8c9a5]"/><UtensilsCrossed size={13}/><span>Made for sharing</span><span className="h-px w-7 bg-[#d8c9a5]"/></div><h1 className="font-serif text-[30px] font-medium leading-tight tracking-[-.035em] text-[#253b30] sm:text-[40px]">The Menu</h1><p className="mt-2 text-sm text-[#77796f]">A little something for every appetite</p></div>
      <div className="animate-[fade-up_.65s_ease-out_both]"><MenuFilePreview key={menu.currentVersion.id} src={menu.currentVersion.imageUrl} contentType={menu.currentVersion.contentType} fileName={menu.currentVersion.originalFilename}/></div>
      {networkMessage && <div role="status" className="mx-auto mt-4 w-fit rounded-full border border-amber-200 bg-white/90 px-4 py-2 text-xs text-amber-800 shadow-sm">{networkMessage}</div>}
      <p className="mt-8 text-center text-[10px] font-medium uppercase tracking-[.2em] text-[#a09a8d]">Enjoy your visit</p>
    </section>}
    {messageState && !menu && <div className="relative grid min-h-[calc(100vh-82px)] place-items-center px-6 py-12"><div className="w-full max-w-md animate-[fade-up_.45s_ease-out_both] rounded-3xl border border-[#e7e0d3] bg-[#fffdf8]/90 p-8 text-center shadow-[0_20px_60px_rgba(60,50,32,.07)] sm:p-10">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#f1eee6] text-[#967f56]">{state === "not-found" || state === "unavailable" ? <AlertTriangle size={23}/> : state === "no-menu" ? <ImageOff size={23}/> : <LoaderCircle size={23} className="animate-spin"/>}</div>
      <h1 className="mt-5 font-serif text-2xl font-medium text-[#2b3d32]">{state === "not-found" ? "We couldn’t find this restaurant" : state === "unavailable" ? "The menu is taking a break" : state === "no-menu" ? "The menu is being prepared" : "Reconnecting to the kitchen"}</h1>
      <p className="mt-3 text-sm leading-6 text-[#77796f]">{state === "not-found" ? "This menu link may have changed. Please check the address or ask the restaurant for a current link." : state === "unavailable" ? "This restaurant’s public menu is temporarily unavailable. Please check back soon." : state === "no-menu" ? "There isn’t a published menu here just yet. Please check back soon." : "We’ll keep trying to bring the menu back."}</p>
    </div></div>}
    <style>{`@keyframes fade-up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}.public-menu{background:#f5f2ea}.public-menu-backdrop{background:radial-gradient(ellipse at 50% 5%,rgba(255,255,255,.92),transparent 58%),linear-gradient(180deg,#f4f1e9 0%,#f8f6f0 100%)}.public-menu-header{box-shadow:0 8px 26px rgba(50,45,34,.035)}.menu-docx{margin:0 auto}.menu-docx section.docx-wrapper{background:transparent!important;padding:0!important}.menu-docx .docx{margin:0 auto 20px!important;max-width:100%!important;border:1px solid #e8e1d4!important;box-shadow:0 12px 36px rgba(50,45,34,.12)!important}.menu-docx-scroll{min-height:50vh}@media(max-width:640px){.public-menu-header>div{min-height:72px}.public-menu-header>div>div:first-child{gap:11px}.public-menu-header>div>div:first-child>div:first-child{width:42px;height:42px}.public-menu-backdrop{top:72px}.menu-pdf-pages{max-height:calc(100vh - 178px)!important}.menu-pdf-canvas{max-width:none!important}.menu-viewer{min-height:76vh!important;border-radius:14px!important}.menu-viewer>div:first-child{padding:8px 10px}.menu-viewer:fullscreen{min-height:100vh!important;border-radius:0!important}}@media(prefers-reduced-motion:reduce){.public-menu *{animation-duration:.01ms!important;animation-iteration-count:1!important;scroll-behavior:auto!important;transition-duration:.01ms!important}}`}</style>
  </main>;
}
