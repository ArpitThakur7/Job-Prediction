import { bandBadgeStyle, bandColor, bandFor, bandLabel } from "@/lib/jobScore";

const PARTS: [key: string, label: string][] = [
  ["skills", "Skills"],
  ["experience", "Experience"],
  ["role", "Role and seniority"],
  ["meaning", "Similar work"],
  ["location", "Location"],
  ["education", "Education"],
];

/** The fit score with its six parts, so a number never appears without its reasons. */
export default function ScoreBreakdown({
  score,
  parts,
  matchedSkills = [],
  missingSkills = [],
  source,
}: {
  score: number;
  parts?: Record<string, { points: number; max: number }>;
  matchedSkills?: string[];
  missingSkills?: string[];
  source?: "fit" | "basic";
}) {
  const band = bandFor(score);
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="rounded-lg px-2.5 py-1.5 font-display text-[34px] font-black leading-none tabular" style={bandBadgeStyle(band)}>
          {Math.round(score)}
        </span>
        <span>
          <b className="block font-semibold">{bandLabel(band)} fit</b>
          <span className="text-[14px]" style={{ color: "var(--muted)" }}>
            {source === "basic" ? "Basic score, the scoring service was offline" : "Score out of 100, from your resume"}
          </span>
        </span>
      </div>

      {parts && (
        <dl className="m-0 mt-4 grid gap-2.5">
          {PARTS.filter(([k]) => parts[k]).map(([k, label]) => {
            const p = parts[k];
            const share = p.max ? Math.max(0, Math.min(1, p.points / p.max)) : 0;
            return (
              <div key={k} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1">
                <dt className="text-[15px]">{label}</dt>
                <dd className="m-0 text-[14px] tabular" style={{ color: "var(--muted)" }}>
                  {k === "meaning" && p.points === 0 && p.max === 0 ? "Skipped" : `${Math.round(p.points)} of ${p.max}`}
                </dd>
                <div aria-hidden className="col-span-2 h-1.5 overflow-hidden rounded-full" style={{ background: "var(--rule)" }}>
                  <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: bandColor(band) }} />
                </div>
              </div>
            );
          })}
        </dl>
      )}

      {(matchedSkills.length > 0 || missingSkills.length > 0) && (
        <div className="mt-4 grid gap-3 text-[14px] sm:grid-cols-2">
          {matchedSkills.length > 0 && (
            <div>
              <b className="mb-1 block font-semibold">Skills you have</b>
              <span style={{ color: "var(--muted)" }}>{matchedSkills.join(", ")}</span>
            </div>
          )}
          {missingSkills.length > 0 && (
            <div>
              <b className="mb-1 block font-semibold">Skills the job asks for that your resume doesn&apos;t show</b>
              <span style={{ color: "var(--muted)" }}>{missingSkills.join(", ")}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
