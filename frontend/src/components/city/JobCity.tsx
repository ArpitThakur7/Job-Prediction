"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "motion/react";
import { jobDetailHref, type CityJob } from "./cityLayout";

// Three.js only loads in the browser, after first paint; the plain ground below stands in until then.
const CityScene = dynamic(() => import("./CityScene"), { ssr: false, loading: () => <CityPlaceholder /> });

export type JobCityProps = {
  jobs: CityJob[];
  variant: "hero" | "compact";
  demo?: boolean;
  focusedUrl?: string | null;
  onHover?: (url: string | null) => void;
  onSelect?: (url: string) => void;
  className?: string;
};

export default function JobCity({ jobs, variant, demo = false, focusedUrl = null, onHover, onSelect, className = "" }: JobCityProps) {
  const router = useRouter();
  const reduceMotion = !!useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const yawTarget = useRef(0);
  const invalidateRef = useRef<(() => void) | null>(null);
  const [active, setActive] = useState(true);
  const [narrow, setNarrow] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setActive(e.isIntersecting));
    io.observe(el);
    const mq = window.matchMedia("(max-width: 820px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => {
      io.disconnect();
      mq.removeEventListener("change", sync);
    };
  }, []);

  const finePointer = typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const onPointerMove = (e: React.PointerEvent) => {
    if (!finePointer || !wrap.current) return;
    const b = wrap.current.getBoundingClientRect();
    if (!reduceMotion) yawTarget.current = (((e.clientX - b.left) / b.width) * 2 - 1) * 0.35;
    if (tag.current) tag.current.style.transform = `translate(${e.clientX - b.left + 14}px, ${e.clientY - b.top - 38}px)`;
    invalidateRef.current?.();
  };

  // Touch has no hover: a tap would leave the tag pinned in the corner, so show it for mouse users only.
  const hoveredJob = finePointer ? jobs.find((j) => j.url === hovered) : undefined;
  const hero = variant === "hero";

  return (
    <div
      ref={wrap}
      className={`relative ${className}`}
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        yawTarget.current = 0;
        invalidateRef.current?.();
      }}
      style={{ cursor: hoveredJob ? "pointer" : "default" }}
    >
      <CityScene
        jobs={jobs}
        zoomUnits={hero ? 7 : 6.2}
        offset={hero && !narrow ? [3, -1.6, -1.4] : [0, -1.5, 0]}
        reduceMotion={reduceMotion}
        active={active}
        focusedUrl={focusedUrl}
        yawTarget={yawTarget}
        invalidateRef={invalidateRef}
        onHover={(url) => {
          setHovered(url);
          onHover?.(url);
        }}
        onSelect={(url) => {
          if (onSelect) onSelect(url);
          else if (!demo) router.push(jobDetailHref(url));
        }}
      />
      {demo && (
        <span className="absolute right-4 top-4 rounded-full px-3 py-1 text-[13px] font-medium" style={{ background: "var(--panel)", color: "var(--muted)", border: "1px solid var(--rule)" }}>
          Example city
        </span>
      )}
      <div
        ref={tag}
        aria-hidden
        className="pointer-events-none absolute left-0 top-0 z-10 max-w-[320px] truncate rounded-lg px-2.5 py-1.5 text-[13px] text-white"
        style={{ background: "var(--ink)", opacity: hoveredJob ? 1 : 0, transition: "opacity 150ms var(--ease-out)" }}
        title={hoveredJob ? `${hoveredJob.company}, ${hoveredJob.title}: ${hoveredJob.score}` : undefined}
      >
        {hoveredJob && `${hoveredJob.company}, ${hoveredJob.title}: ${Math.round(hoveredJob.score)}`}
      </div>
    </div>
  );
}

/** Flat ground drawn in SVG while Three.js loads, so the hero never jumps. */
function CityPlaceholder() {
  return (
    <svg className="absolute inset-0 m-auto h-[60%] w-[60%]" viewBox="0 0 200 120" aria-hidden>
      <path d="M100 20 190 65 100 110 10 65Z" fill="#FFFFFF" stroke="#C9D6E2" />
    </svg>
  );
}
