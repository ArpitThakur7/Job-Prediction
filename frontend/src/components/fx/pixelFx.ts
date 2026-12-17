"use client";

/**
 * Plays a PixelFX one-shot over an element: an arrow loosed when you apply, a burst for an interview,
 * confetti for an offer, a quiet poof when it's closed out. Each effect lives on its own short-lived
 * canvas, pixel-scaled and click-through, and removes itself when it ends.
 */

export type PixelFxKind = "applied" | "interview" | "offer" | "closed" | "strong";

type Mod = { meta: { size: number[]; origin: number[]; duration: number; loop?: boolean } };

// City colours (strong-band blue ramp); the library's defaults are tuned for dark game scenes.
const BLUE = ["#0b1530", "#13263A", "#1d3f9e", "#2F5BE0", "#4C7DFF", "#8fb0ff", "#cddcff", "#ffffff"];

const SPECS: Record<PixelFxKind, { load: () => Promise<Mod>; scale: number; options: (ink: boolean) => Record<string, unknown>; invertOnPaper: boolean }> = {
  applied: {
    load: () => import("@/lib/pixelfx/fx/projectiles/arrow.js"),
    scale: 2,
    invertOnPaper: false,
    options: () => ({ palette: ["#13263A", "#2F5BE0", "#C9D6E2", "#ffffff"], wind: "#46607A" }),
  },
  interview: {
    load: () => import("@/lib/pixelfx/fx/pickups/collect-burst.js"),
    scale: 2,
    invertOnPaper: true,
    options: () => ({ palette: BLUE }),
  },
  strong: {
    load: () => import("@/lib/pixelfx/fx/pickups/collect-burst.js"),
    scale: 2,
    invertOnPaper: true,
    options: () => ({ palette: BLUE }),
  },
  offer: {
    load: () => import("@/lib/pixelfx/fx/ui/confetti.js"),
    scale: 2,
    invertOnPaper: false,
    options: () => ({ palette: ["#2F5BE0", "#4C7DFF", "#6FD3A6", "#3fa77a", "#FFB547", "#d9901a", "#13263A"] }),
  },
  closed: {
    load: () => import("@/lib/pixelfx/fx/spawn/poof.js"),
    scale: 2,
    invertOnPaper: true,
    options: () => ({ palette: ["#13263A", "#2B4259", "#46607A", "#B7C6D6", "#E9F1F7", "#ffffff"], stars: ["#d9901a", "#FFB547", "#ffffff"] }),
  },
};

const ARROW_FLIGHT = 0.55; // seconds to cross the card

export async function playPixelFx(kind: PixelFxKind, el: Element | null, ink: boolean) {
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const spec = SPECS[kind];
  const [{ createFrame, clearFrame, createFx, composite }, mod] = await Promise.all([import("@/lib/pixelfx/core/fx.js"), spec.load()]);
  const rect = el.getBoundingClientRect();
  const S = spec.scale;
  const [mw, mh] = mod.meta.size;
  const [ox, oy] = mod.meta.origin;

  // The arrow gets a frame as wide as the card and flies across it; the rest sit on the card's centre or floor.
  const arrow = kind === "applied";
  const w = arrow ? Math.ceil(rect.width / S) + 60 : mw;
  const h = mh;
  const left = arrow ? rect.left - 30 * S : rect.left + rect.width / 2 - ox * S;
  const top = kind === "offer" ? rect.bottom - oy * S : rect.top + rect.height / 2 - (arrow ? h / 2 : oy - mh / 3) * S;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    left: `${left}px`,
    top: `${top}px`,
    width: `${w * S}px`,
    height: `${h * S}px`,
    imageRendering: "pixelated",
    pointerEvents: "none",
    zIndex: "60",
    // The library draws light on dark; on paper, flip lightness and keep the hue so white glow reads as ink.
    filter: !ink && spec.invertOnPaper ? "invert(1) hue-rotate(180deg)" : "",
  });
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas.remove();
  const frame = createFrame(w, h);
  const img = new ImageData(w, h);
  const fx = createFx(mod, { x: arrow ? -20 : ox, y: arrow ? h / 2 : oy, ...spec.options(ink) });
  const lightK = ink ? 1 : 0.4;

  let last = performance.now();
  let elapsed = 0;
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    elapsed += dt;
    fx.update(dt);
    if (arrow) {
      fx.options.x = -20 + (w + 40) * Math.min(1, elapsed / ARROW_FLIGHT);
      if (elapsed >= ARROW_FLIGHT) fx.stop();
    }
    clearFrame(frame);
    fx.draw(frame);
    composite(frame, img.data, null, lightK);
    ctx.putImageData(img, 0, 0);
    if (fx.done()) canvas.remove();
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
