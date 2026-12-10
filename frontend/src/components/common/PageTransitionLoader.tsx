import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

/**
 * Short loading animation shown each time the user switches to another page.
 * Every page gets its own animation: it is picked from the page's name, so a
 * page always shows the same one. Skipped for the landing and login pages and
 * for people who prefer reduced motion.
 */

const SHOW_MS = 700;
const SKIP = /^\/(login|forgot-password|reset-password)?\/?$/;
const COUNT = 8;

const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

// Known pages, in sidebar order. A page's animation is its position here (mod 8),
// so pages that sit next to each other never share one. Unknown pages fall back to a hash.
const KNOWN = [
  "dashboard", "profile", "timetable", "attendance", "academics", "course-plan", "assessments", "mentorship",
  "change-password", "announcements", "communication", "reports", "timetable-management", "leave-management",
  "alteration-approval", "leave", "students", "faculty", "departments", "classes", "exams", "results",
  "fees", "documents", "past-access", "class-incharge", "course-plan-approvals", "mentorship-allocation",
  "timetable-master", "leave-with-alteration", "notifications", "settings", "subjects", "marks", "calendar",
];
const kindFor = (name: string) => {
  const i = KNOWN.indexOf(name);
  return i >= 0 ? i % COUNT : hash(name) % COUNT;
};

const pageName = (path: string) => {
  const parts = path.split("/").filter(Boolean).filter((p) => !/^\d+$/.test(p));
  return parts[parts.length - 1] || "page";
};
const prettify = (s: string) => s.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const CSS = `
@keyframes ptl-fade { 0%{opacity:0} 12%{opacity:1} 80%{opacity:1} 100%{opacity:0} }
@keyframes ptl-bounce { 0%,100%{transform:translateY(0);opacity:.4} 50%{transform:translateY(-14px);opacity:1} }
@keyframes ptl-grow { 0%,100%{transform:scaleY(.35)} 50%{transform:scaleY(1)} }
@keyframes ptl-spin { to{transform:rotate(360deg)} }
@keyframes ptl-ring { 0%{transform:scale(.3);opacity:.9} 100%{transform:scale(1.6);opacity:0} }
@keyframes ptl-sweep { 0%{transform:translateX(-100%)} 100%{transform:translateX(250%)} }
@keyframes ptl-flip { 0%{transform:rotateY(0)} 50%{transform:rotateY(180deg)} 100%{transform:rotateY(360deg)} }
@keyframes ptl-cell { 0%,100%{opacity:.15;transform:scale(.8)} 50%{opacity:1;transform:scale(1)} }
@keyframes ptl-draw { 0%{stroke-dashoffset:120} 100%{stroke-dashoffset:0} }
.ptl-root{animation:ptl-fade ${SHOW_MS}ms ease both}
@media (prefers-reduced-motion: reduce){ .ptl-root{display:none} }
`;

const M = "#511414";
const T = "#e6d5b8";

function Animation({ kind }: { kind: number }) {
  switch (kind) {
    case 0: // bouncing dots
      return (
        <div className="flex gap-2 h-10 items-end">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} style={{ width: 12, height: 12, borderRadius: 99, background: i % 2 ? T : M, animation: `ptl-bounce .7s ${i * 0.1}s infinite` }} />
          ))}
        </div>
      );
    case 1: // equaliser bars
      return (
        <div className="flex gap-1.5 items-center h-12">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} style={{ width: 8, height: 44, borderRadius: 4, background: i % 2 ? T : M, transformOrigin: "center", animation: `ptl-grow .7s ${i * 0.1}s infinite` }} />
          ))}
        </div>
      );
    case 2: // orbit ring
      return (
        <div style={{ width: 46, height: 46, borderRadius: 99, border: `4px solid ${M}22`, borderTopColor: M, borderRightColor: T, animation: "ptl-spin .8s linear infinite" }} />
      );
    case 3: // ripples
      return (
        <div className="relative" style={{ width: 56, height: 56 }}>
          {[0, 1].map((i) => (
            <span key={i} style={{ position: "absolute", inset: 0, borderRadius: 99, border: `3px solid ${i ? T : M}`, animation: `ptl-ring .9s ${i * 0.35}s infinite` }} />
          ))}
        </div>
      );
    case 4: // sweeping bar
      return (
        <div style={{ width: 180, height: 6, borderRadius: 99, background: `${M}22`, overflow: "hidden" }}>
          <span style={{ display: "block", width: "40%", height: "100%", borderRadius: 99, background: `linear-gradient(90deg, ${M}, ${T})`, animation: "ptl-sweep .8s ease-in-out infinite" }} />
        </div>
      );
    case 5: // flipping page
      return (
        <div style={{ perspective: 400 }}>
          <div style={{ width: 34, height: 44, borderRadius: 6, background: M, borderRight: `6px solid ${T}`, animation: "ptl-flip 1s ease-in-out infinite" }} />
        </div>
      );
    case 6: // pulsing grid
      return (
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: 9 }).map((_, i) => (
            <span key={i} style={{ width: 14, height: 14, borderRadius: 3, background: i % 2 ? T : M, animation: `ptl-cell .9s ${(i % 3) * 0.1 + Math.floor(i / 3) * 0.1}s infinite` }} />
          ))}
        </div>
      );
    default: // drawing check / graph line
      return (
        <svg width="84" height="48" viewBox="0 0 84 48" fill="none">
          <polyline points="4,38 22,22 38,30 58,8 80,18" stroke={M} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="120" style={{ animation: "ptl-draw .8s ease-in-out infinite alternate" }} />
          <circle cx="58" cy="8" r="4" fill={T} />
        </svg>
      );
  }
}

export function PageTransitionLoader() {
  const { pathname } = useLocation();
  const [active, setActive] = useState<{ key: number; path: string } | null>(null);
  const last = useRef(pathname);
  const counter = useRef(0);

  useEffect(() => {
    if (last.current === pathname) return;
    const from = last.current;
    last.current = pathname;
    if (SKIP.test(pathname) || SKIP.test(from)) return;
    counter.current += 1;
    setActive({ key: counter.current, path: pathname });
    const t = window.setTimeout(() => setActive(null), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [pathname]);

  if (!active) return null;
  const name = pageName(active.path);
  return (
    <>
      <style>{CSS}</style>
      <div
        key={active.key}
        role="status"
        aria-live="polite"
        data-testid="page-transition"
        className="ptl-root fixed top-0 right-0 bottom-0 left-0 lg:left-20 z-40 bg-background flex flex-col items-center justify-center gap-5 pointer-events-none"
      >
        <Animation kind={kindFor(name)} />
        <p className="text-sm font-semibold text-[#511414] tracking-wide">Loading {prettify(name)}…</p>
      </div>
    </>
  );
}
