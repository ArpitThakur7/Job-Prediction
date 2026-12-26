"use client";

import React from "react";
import { Star } from "lucide-react";
import { FletchJob } from "@/lib/fletchClient";
import { bandBadgeStyle, bandFor, jobScore } from "@/lib/jobScore";

interface JobRowListProps {
  jobs: FletchJob[];
  onSelectJob: (job: FletchJob) => void;
  onTailorClick: (job: FletchJob) => void;
  onApplyClick?: (job: FletchJob) => void;
  onToggleSave: (job: FletchJob) => void;
  savedUrls: Set<string>;
}

/** The job feed as ruled rows: score, role and company, then the two actions people use most. */
export const JobRowList: React.FC<JobRowListProps> = ({ jobs, onSelectJob, onApplyClick, onToggleSave, savedUrls }) => (
  <ul className="m-0 list-none p-0">
    {jobs.map((job) => {
      const score = jobScore(job);
      const isSaved = savedUrls.has(job.url);
      const meta = [job.company, job.location || "Location not given", job.source || job.ats, job.isInternship ? "Early career" : ""].filter(Boolean).join(", ");
      return (
        <li key={job.url} data-url={job.url} className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 border-b px-4 py-3 last:border-b-0 sm:grid-cols-[auto_1fr_auto]" style={{ borderColor: "var(--rule)" }}>
          <span className="w-12 rounded-lg py-1.5 text-center font-display text-[22px] font-black leading-none tabular" style={bandBadgeStyle(bandFor(score))} title={job.scoreSource === "basic" ? "Basic score, scoring service offline" : "Fit score"}>
            {Math.round(score)}
          </span>
          <button type="button" onClick={() => onSelectJob(job)} className="min-w-0 py-1 text-left" title={`${job.title} at ${job.company}`}>
            <b className="block truncate text-[16px] font-semibold">{job.title}</b>
            <span className="block truncate text-[14px]" style={{ color: "var(--muted)" }}>
              {meta}
            </span>
          </button>
          <div className="col-span-2 flex items-center justify-end gap-1 sm:col-span-1">
            <button
              type="button"
              onClick={() => onToggleSave(job)}
              aria-pressed={isSaved}
              aria-label={isSaved ? `Remove ${job.title} from saved` : `Save ${job.title}`}
              className="icon-btn !h-11 !w-11"
            >
              <Star size={18} aria-hidden fill={isSaved ? "var(--band-fair)" : "none"} color={isSaved ? "#9A6408" : "currentColor"} />
            </button>
            <button type="button" onClick={() => onSelectJob(job)} aria-label={`Details for ${job.title} at ${job.company}`} className="min-h-[44px] px-3 text-[14px] font-semibold underline underline-offset-4">
              Details
            </button>
            {onApplyClick && (
              <button type="button" onClick={() => onApplyClick(job)} aria-label={`Apply to ${job.title} at ${job.company}`} className="btn-ink min-h-[40px] !px-4 !py-2 text-[14px]">
                Apply
              </button>
            )}
          </div>
        </li>
      );
    })}
  </ul>
);

export default JobRowList;
