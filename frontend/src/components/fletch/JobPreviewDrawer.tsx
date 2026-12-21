"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import Link from "next/link";
import { Calendar, Copy, ExternalLink, MapPin, Star, X } from "lucide-react";
import { FletchJob } from "@/lib/fletchClient";
import { isEarlyCareer, isRemote, jobScore, jobSource } from "@/lib/jobScore";
import ScoreBreakdown from "@/components/score/ScoreBreakdown";
import ContactsList from "./ContactsList";

interface JobPreviewDrawerProps {
  job: FletchJob | null;
  isOpen: boolean;
  onClose: () => void;
  onTailorClick?: (job: FletchJob) => void;
  onApplyClick?: (job: FletchJob) => void;
  onToggleSave?: (job: FletchJob) => void;
  isSaved?: boolean;
}

export const JobPreviewDrawer: React.FC<JobPreviewDrawerProps> = ({
  job,
  isOpen,
  onClose,
  onTailorClick,
  onApplyClick,
  onToggleSave,
  isSaved = false,
}) => {
  const [copied, setCopied] = useState<"" | "link" | "desc">("");
  const reduce = useReducedMotion();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", onKey);
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  const copy = async (what: "link" | "desc", text?: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1800);
    } catch {}
  };

  return (
    <AnimatePresence>
      {isOpen && job && (
        <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label={job.title}>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-[#13263A]/40"
          />

          <motion.aside
            initial={reduce ? { opacity: 0 } : { x: "100%" }}
            animate={reduce ? { opacity: 1 } : { x: 0 }}
            exit={reduce ? { opacity: 0 } : { x: "100%" }}
            transition={reduce ? { duration: 0.15 } : { type: "spring", duration: 0.45, bounce: 0 }}
            className="relative flex h-full w-full max-w-[640px] flex-col overflow-hidden bg-white sm:rounded-l-[20px]"
          >
            <header className="p-6 pb-5 flex items-start gap-4">
              <div className="flex-1 min-w-0 space-y-2">
                <h2 className="m-0 font-display text-[32px] font-extrabold leading-[0.95]">{job.title}</h2>
                <p className="font-semibold">{job.company}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={{ color: "var(--muted)" }}>
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={14} /> {job.location || "Location not listed"}
                  </span>
                  {job.postedAt && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={14} /> Posted {new Date(job.postedAt).toLocaleDateString()}
                    </span>
                  )}
                  <span>Found on {jobSource(job).replace(/-/g, " ")}</span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {isRemote(job) && <Pill>Remote</Pill>}
                  {isEarlyCareer(job) && <Pill>Early career</Pill>}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {onToggleSave && (
                  <button
                    onClick={() => onToggleSave(job)}
                    className="icon-btn !h-11 !w-11"
                    aria-pressed={isSaved}
                    aria-label={isSaved ? "Remove from saved" : "Save job"}
                    title={isSaved ? "Remove from saved" : "Save job"}
                  >
                    <Star size={18} aria-hidden fill={isSaved ? "var(--band-fair)" : "none"} color={isSaved ? "#9A6408" : "currentColor"} />
                  </button>
                )}
                <button onClick={onClose} className="icon-btn !h-11 !w-11" aria-label="Close" title="Close (Esc)">
                  <X size={18} aria-hidden />
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-6">
              <ScoreBreakdown
                score={jobScore(job)}
                parts={job.scoreParts}
                matchedSkills={job.matchedSkills}
                missingSkills={job.missingSkills}
                source={job.scoreSource}
              />

              {job.reasons && job.reasons.length > 0 && (
                <section className="space-y-2">
                  <h3 className="m-0 font-sans text-[16px] font-semibold">Why it matched</h3>
                  <ul className="flex flex-wrap gap-2">
                    {job.reasons.map((r, i) => (
                      <li key={i} className="rounded-lg px-3 py-1 text-[14px]" style={{ background: "var(--page)" }}>
                        {r}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 font-sans text-[16px] font-semibold">Description</h3>
                  <div className="flex gap-1 text-sm">
                    <button onClick={() => copy("link", job.url)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 hover:bg-[var(--page)]">
                      <Copy size={13} aria-hidden /> {copied === "link" ? "Copied" : "Copy link"}
                    </button>
                    {job.description && (
                      <button onClick={() => copy("desc", job.description)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 hover:bg-[var(--page)]">
                        <Copy size={13} aria-hidden /> {copied === "desc" ? "Copied" : "Copy text"}
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-w-[68ch] whitespace-pre-wrap rounded-xl p-5 text-[15px] leading-relaxed" style={{ background: "var(--page)" }}>
                  {job.description || "This posting's full text wasn't captured. Open the original post to read it."}
                </div>
              </section>

              <section className="space-y-2">
                <h3 className="m-0 font-sans text-[16px] font-semibold">Hiring contacts</h3>
                <ContactsList key={job.url} jobUrl={job.url} />
              </section>

              <Link href={`/jobs/detail?url=${encodeURIComponent(job.url)}`} className="inline-block min-h-[44px] py-2 font-semibold underline underline-offset-4">
                Open the full job page
              </Link>
            </div>

            <footer className="px-6 py-4 flex items-center gap-2 border-t" style={{ borderColor: "var(--rule)" }}>
              <a
                href={job.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center gap-1.5 px-2 font-semibold underline underline-offset-4"
              >
                <ExternalLink size={15} aria-hidden /> Job post
              </a>
              <span className="flex-1" />
              <button
                onClick={() => {
                  onClose();
                  onTailorClick?.(job);
                }}
                className="btn-line min-h-[44px]"
              >
                Tailor resume
              </button>
              <button
                onClick={() => {
                  onClose();
                  onApplyClick?.(job);
                }}
                className="btn-ink min-h-[44px]"
              >
                Apply
              </button>
            </footer>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};

function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border px-2.5 py-0.5 text-[13px] font-medium" style={{ borderColor: "var(--rule)" }}>
      {children}
    </span>
  );
}

export default JobPreviewDrawer;
