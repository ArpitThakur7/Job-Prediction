import { SalvoJob } from "@/lib/salvoClient";

/** Fit score 0–100 for a job: the blended score when present, else the rule score (0–5) scaled. */
export function jobScore(job: SalvoJob): number {
  if (typeof job.combinedScore === "number") return job.combinedScore;
  if (typeof job.score === "number") return Math.round((job.score / 5) * 100);
  return 0;
}

/** Theme-aware (CSS variables, so it follows Paper and Ink). Not usable where alpha is appended or in WebGL. */
export function fitColor(score: number): string {
  if (score >= 75) return "var(--fit-high)";
  if (score >= 55) return "var(--fit-mid)";
  return "var(--fit-low)";
}

/** Fixed hex for WebGL materials, which can't read CSS variables. */
export function fitHex(score: number): string {
  if (score >= 75) return "#2A7347";
  if (score >= 55) return "#B07A1E";
  return "#8A8273";
}

export function fitLabel(score: number): string {
  if (score >= 75) return "Strong fit";
  if (score >= 55) return "Possible fit";
  return "Long shot";
}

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
