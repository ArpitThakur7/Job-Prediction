"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { fletchClient, FletchJob, FletchApiError } from "@/lib/fletchClient";
import TailorModal from "@/components/fletch/TailorModal";
import FletchConnectionGuard from "@/components/fletch/FletchConnectionGuard";
import ScoreBreakdown from "@/components/score/ScoreBreakdown";
import AiReview from "@/components/score/AiReview";
import { useToast } from "@/context/ToastContext";
import { jobScore } from "@/lib/jobScore";

interface JobDetailClientProps {
  id?: string;
}

export default function JobDetailClient({ id: propId }: JobDetailClientProps) {
  const routeParams = useParams();
  const searchParams = useSearchParams();
  const { addToast } = useToast();

  const [job, setJob] = useState<FletchJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [isTailorOpen, setIsTailorOpen] = useState(false);
  const [prepping, setPrepping] = useState(false);
  const [showPrepConfirm, setShowPrepConfirm] = useState(false);
  const [copiedDesc, setCopiedDesc] = useState(false);

  // Extract ID or URL from query params, route params, or props
  const rawTarget =
    searchParams?.get("url") ||
    searchParams?.get("id") ||
    (routeParams?.id as string) ||
    propId ||
    "";

  useEffect(() => {
    if (!rawTarget) {
      setLoading(false);
      return;
    }

    const fetchJob = async () => {
      setLoading(true);
      const decoded = decodeURIComponent(rawTarget).trim();

      try {
        // 1. Try targeted getJob API
        const data = await fletchClient.getJob(decoded);
        if (data?.job) {
          setJob(data.job);
          setLoading(false);
          return;
        }
      } catch (err) {
        console.warn("Direct getJob returned error, trying fallback search:", (err as Error)?.message);
      }

      // 2. Client-side fallback: search jobs feed
      try {
        const feed = await fletchClient.getJobs({ limit: 100 });
        const normTarget = decoded.replace(/\/$/, "").toLowerCase();
        const found = (feed.jobs || []).find((j: FletchJob) => {
          if (!j.url) return false;
          const jNorm = j.url.replace(/\/$/, "").toLowerCase();
          return (
            j.url === decoded ||
            jNorm === normTarget ||
            (normTarget.length > 15 && (jNorm.includes(normTarget) || normTarget.includes(jNorm)))
          );
        });

        if (found) {
          setJob(found);
          setLoading(false);
          return;
        }
      } catch (feedErr) {
        console.error("Feed fallback error:", feedErr);
      }

      setLoading(false);
    };

    fetchJob();
  }, [rawTarget]);

  const handlePrep = async () => {
    if (!job) return;
    setPrepping(true);
    try {
      const result = await fletchClient.prepJob(job.url);
      if (result.ok) {
        addToast({
          type: "success",
          title: "Application form opened",
          message: `A browser opened on ${result.ats || "the application form"} with your details filled in. Check them, then submit it yourself.`,
          duration: 8000,
        });
      }
    } catch (err) {
      if (err instanceof FletchApiError && err.isConflict) {
        addToast({ type: "warning", title: "The tracker file is open in Excel", message: "Close it in Excel, then try again.", duration: 6000 });
      } else {
        addToast({ type: "error", title: "Couldn't open the application form", message: (err as Error).message });
      }
    } finally {
      setPrepping(false);
      setShowPrepConfirm(false);
    }
  };

  const handleCopyDescription = () => {
    if (!job?.description) return;
    navigator.clipboard.writeText(job.description);
    setCopiedDesc(true);
    addToast({ type: "info", title: "Job description copied" });
    setTimeout(() => setCopiedDesc(false), 2000);
  };

  if (loading) {
    return (
      <p role="status" className="py-24 text-center" style={{ color: "var(--muted)" }}>
        Loading the job.
      </p>
    );
  }

  if (!job) {
    return (
      <div className="mx-auto my-12 max-w-xl rounded-[20px] border p-8 text-center" style={{ borderColor: "var(--rule)", background: "var(--panel)" }}>
        <h2 className="m-0 mb-2 text-[30px] font-extrabold">We couldn&apos;t find this job</h2>
        <p className="m-0 mb-5" style={{ color: "var(--muted)" }}>
          {rawTarget ? "It isn't in your latest scan. It may have been removed from the board." : "The link doesn't say which job to open."}
        </p>
        <Link href="/jobs" className="btn-ink min-h-[44px] no-underline">
          Back to the job feed
        </Link>
      </div>
    );
  }

  const score = jobScore(job);
  const panel = { borderColor: "var(--rule)", background: "var(--panel)" };

  return (
    <FletchConnectionGuard>
      <div className="mx-auto max-w-5xl space-y-6 pb-12">
        <Link href="/jobs" className="inline-block min-h-[44px] py-2 font-semibold underline underline-offset-4">
          Back to the job feed
        </Link>

        <header className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <h1 className="m-0 text-[40px] font-black leading-[0.95] md:text-[52px]">{job.title}</h1>
            <p className="m-0 mt-2 text-[17px]" style={{ color: "var(--muted)" }}>
              <b className="font-semibold" style={{ color: "var(--ink)" }}>
                {job.company}
              </b>
              , {job.location || "location not given"}
              {job.source ? `. Found on ${job.source}` : ""}
              {job.isInternship ? ". Early career" : ""}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <button type="button" onClick={() => setIsTailorOpen(true)} className="btn-ink min-h-[48px]">
              Tailor my resume
            </button>
            <a href={job.url} target="_blank" rel="noopener noreferrer" className="btn-line min-h-[48px] no-underline">
              Open the job post
            </a>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-2">
          <section aria-label="Fit score" className="rounded-[20px] border p-6" style={panel}>
            <ScoreBreakdown
              score={score}
              parts={job.scoreParts}
              matchedSkills={job.matchedSkills}
              missingSkills={job.missingSkills}
              source={job.scoreSource}
            />
          </section>
          <div className="rounded-[20px] border p-6" style={panel}>
            <AiReview url={job.url} ruleScore={score} />
          </div>
        </div>

        <section aria-labelledby="description" className="rounded-[20px] border p-6" style={panel}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="description" className="m-0 text-[24px] font-extrabold leading-none">
              Job description
            </h2>
            <button type="button" onClick={handleCopyDescription} className="min-h-[44px] px-2 text-[14px] font-semibold underline underline-offset-4">
              {copiedDesc ? "Copied" : "Copy text"}
            </button>
          </div>
          <div className="max-h-[550px] overflow-y-auto whitespace-pre-wrap leading-relaxed">
            {job.description || "The board didn't share the full description. Open the job post to read it."}
          </div>
        </section>

        <section aria-labelledby="assisted" className="flex flex-col items-start justify-between gap-4 rounded-[20px] border p-6 sm:flex-row sm:items-center" style={panel}>
          <div>
            <h2 id="assisted" className="m-0 mb-1 text-[24px] font-extrabold leading-none">
              Fill in the application form
            </h2>
            <p className="m-0 max-w-[60ch]" style={{ color: "var(--muted)" }}>
              Opens the form in a browser window with your details filled in. You check everything and press submit yourself.
            </p>
          </div>
          {showPrepConfirm ? (
            <div className="flex items-center gap-2">
              <button type="button" onClick={handlePrep} disabled={prepping} className="btn-ink min-h-[44px] disabled:opacity-60">
                {prepping ? "Opening" : "Open the form"}
              </button>
              <button type="button" onClick={() => setShowPrepConfirm(false)} className="min-h-[44px] px-3 font-semibold underline underline-offset-4">
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setShowPrepConfirm(true)} className="btn-line min-h-[44px] shrink-0">
              Fill in the form
            </button>
          )}
        </section>

        <TailorModal job={job} isOpen={isTailorOpen} onClose={() => setIsTailorOpen(false)} />
      </div>
    </FletchConnectionGuard>
  );
}
