"use client";

import { useEffect, useRef } from "react";

type VantaEffect = { destroy: () => void };

const toNum = (hex: string) => parseInt(hex.replace("#", ""), 16);

/**
 * Vanta's topology field drawn in ink on paper: a contour map behind the hero.
 * Skipped on small screens and for reduced motion; the paper colour underneath is the fallback.
 */
export default function TopologyBackground({ ink, paper, className }: { ink: string; paper: string; className?: string }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!el.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce), (max-width: 767px)").matches) return;
    let effect: VantaEffect | null = null;
    let cancelled = false;
    Promise.all([import("p5"), import("vanta/dist/vanta.topology.min")]).then(([p5, topology]) => {
      if (cancelled || !el.current) return;
      effect = topology.default({
        el: el.current,
        p5: p5.default,
        mouseControls: false,
        touchControls: false,
        gyroControls: false,
        color: toNum(ink),
        backgroundColor: toNum(paper),
      });
    });
    return () => {
      cancelled = true;
      effect?.destroy();
    };
  }, [ink, paper]);

  return <div ref={el} aria-hidden className={className} />;
}
