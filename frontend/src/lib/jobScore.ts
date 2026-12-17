import { SalvoJob } from "@/lib/salvoClient";

/** Fit score 0–100: the engine's combinedScore (fit score, or basic score when the backend is offline), else the rule score (0–5) scaled. */
export function jobScore(job: SalvoJob): number {
  if (typeof job.combinedScore === "number") return job.combinedScore;
  if (typeof job.score === "number") return Math.round((job.score / 5) * 100);
  return 0;
}

export type Band = "strong" | "good" | "fair" | "below";

/** Score bands shared by every page and by the city: strong 75+, good 60-74, fair 50-59, below 50. */
export function bandFor(score: number): Band {
  if (score >= 75) return "strong";
  if (score >= 60) return "good";
  if (score >= 50) return "fair";
  return "below";
}

const BAND_LABEL: Record<Band, string> = { strong: "Strong", good: "Good", fair: "Fair", below: "Below 50" };
const BAND_HEX: Record<Band, string> = { strong: "#4C7DFF", good: "#6FD3A6", fair: "#FFB547", below: "#B7C6D6" };

export const bandLabel = (b: Band) => BAND_LABEL[b];
/** Fill colour (CSS variable). */
export const bandColor = (b: Band) => `var(--band-${b})`;
/** Fixed hex for WebGL materials, which can't read CSS variables. */
export const bandHex = (b: Band) => BAND_HEX[b];
/** Colour for the score as text: only strong blue needs its darker shade to pass contrast on the page. */
export const bandTextColor = (b: Band) => (b === "strong" ? "var(--band-strong-text)" : "var(--ink)");

/** Score badge: strong uses the darker blue with white text (4.5:1); other bands carry ink. */
export const bandBadgeStyle = (b: Band) =>
  b === "strong" ? { background: "var(--band-strong-text)", color: "#fff" } : { background: bandColor(b), color: "var(--ink)" };

// shortcut: old helpers kept as thin wrappers so pages not yet restyled keep working; removed in the cleanup task.
export const fitColor = (score: number) => bandTextColor(bandFor(score));
export const fitHex = (score: number) => bandHex(bandFor(score));
export const fitLabel = (score: number) => bandLabel(bandFor(score));

export function isRemote(job: SalvoJob) {
  return /remote|anywhere|worldwide|wfh/i.test(job.location || "");
}

export function isEarlyCareer(job: SalvoJob) {
  return !!job.isInternship || /intern|junior|entry|graduate|trainee|apprentice/i.test(job.title || "");
}

export function isSenior(job: SalvoJob) {
  return /senior|lead|principal|staff|architect|head of/i.test(job.title || "");
}

export function jobSource(job: SalvoJob) {
  return (job.source || job.ats || "web").toLowerCase();
}
