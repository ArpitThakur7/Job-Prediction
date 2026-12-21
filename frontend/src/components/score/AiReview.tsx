"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fletchClient, FletchApiError, type Review } from "@/lib/fletchClient";

const ERRORS: Record<string, { text: string; href?: string; link?: string }> = {
  RESUME_MISSING: { text: "Upload your resume first, so the review has something to compare.", href: "/analyzer", link: "Upload resume" },
  // The engine reads its key from engine/.env, not from the browser keys in Settings.
  NO_AI_KEY: { text: "AI reviews need ANTHROPIC_API_KEY or GEMINI_API_KEY in engine/.env. Add one, then restart the job engine." },
};

/** The AI's second opinion: loaded from cache, or run only when the user asks (free AI tiers have daily limits). */
export default function AiReview({ url, ruleScore, initial }: { url: string; ruleScore: number; initial?: Review | null }) {
  const [review, setReview] = useState<Review | null>(initial ?? null);
  const [loading, setLoading] = useState(!initial);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string } | null>(null);

  useEffect(() => {
    if (initial) return;
    let live = true;
    fletchClient
      .getReview(url)
      .then((r) => live && setReview(r))
      .catch(() => {})
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [url, initial]);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setReview(await fletchClient.requestReview(url));
    } catch (e) {
      setError(e instanceof FletchApiError ? { code: e.code, message: e.message } : { message: "The review didn't finish. Try again." });
    } finally {
      setRunning(false);
    }
  };

  const gap = review ? Math.round(review.score - ruleScore) : 0;
  const known = error?.code ? ERRORS[error.code] : undefined;

  return (
    <section aria-labelledby="ai-review" aria-busy={running}>
      <h2 id="ai-review" className="m-0 mb-1 text-[24px] font-extrabold leading-none">
        AI review
      </h2>
      <p className="m-0 mb-3 text-[14px]" style={{ color: "var(--muted)" }}>
        A second opinion that reads the job and your resume in full. It only cites what your resume says.
      </p>

      {loading ? (
        <p className="m-0" style={{ color: "var(--muted)" }}>
          Checking for a saved review.
        </p>
      ) : review ? (
        <div>
          <p className="m-0 flex items-baseline gap-3">
            <b className="font-display text-[30px] font-black leading-none">{review.verdict}</b>
            <span style={{ color: "var(--muted)" }}>AI score {Math.round(review.score)}</span>
          </p>
          {Math.abs(gap) >= 20 && (
            <p className="m-0 mt-2 text-[14px]">
              The AI review and the rule score disagree by {Math.abs(gap)} points. Read the reasons below before deciding.
            </p>
          )}
          {review.fits.length > 0 && (
            <>
              <h3 className="m-0 mb-1 mt-4 font-sans text-[15px] font-semibold">Where you fit</h3>
              <ul className="m-0 list-disc space-y-1 pl-5">
                {review.fits.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </>
          )}
          {review.gaps.length > 0 && (
            <>
              <h3 className="m-0 mb-1 mt-4 font-sans text-[15px] font-semibold">Gaps</h3>
              <ul className="m-0 list-disc space-y-1 pl-5">
                {review.gaps.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </>
          )}
          <p className="m-0 mt-3 text-[13px]" style={{ color: "var(--muted)" }}>
            Reviewed {new Date(review.reviewedAt).toLocaleDateString()}
          </p>
        </div>
      ) : (
        <button type="button" onClick={run} disabled={running} className="btn-ink min-h-[44px] disabled:opacity-60">
          {running ? "Reviewing" : "Get AI review"}
        </button>
      )}

      {error && (
        <p role="alert" className="m-0 mt-3 text-[14px]">
          {known ? (
            <>
              {known.text}{" "}
              {known.href && (
                <Link href={known.href} className="font-semibold underline underline-offset-4">
                  {known.link}
                </Link>
              )}
            </>
          ) : (
            error.message
          )}
        </p>
      )}
    </section>
  );
}
