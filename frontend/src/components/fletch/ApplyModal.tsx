"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { fletchClient, FletchApiError, FletchJob } from "@/lib/fletchClient";
import { useToast } from "@/context/ToastContext";

interface ApplyModalProps {
  job: FletchJob | null;
  isOpen: boolean;
  onClose: () => void;
  onApplicationSubmitted?: (job: FletchJob) => void;
}

/**
 * Applying happens on the company's own site. This opens the post, then records the
 * application in the tracker once you say you've sent it. Nothing here submits for you.
 */
export const ApplyModal: React.FC<ApplyModalProps> = ({ job, isOpen, onClose, onApplicationSubmitted }) => {
  const { addToast } = useToast();
  const reduce = useReducedMotion();
  const [opened, setOpened] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !job) return null;

  const close = () => {
    setOpened(false);
    setError(null);
    onClose();
  };

  const markApplied = async () => {
    setSaving(true);
    setError(null);
    try {
      // "India Market" makes the engine look in the Applications sheet first, then India Market.
      await fletchClient.patchApplication(job.url, "status", "applied", "India Market");
      await fletchClient.patchApplication(job.url, "appliedOn", new Date().toLocaleDateString("en-CA"), "India Market");
      onApplicationSubmitted?.(job);
      addToast({ type: "success", title: "Marked as applied", message: `${job.title} at ${job.company} is in your tracker.` });
      close();
    } catch (e) {
      setError(
        e instanceof FletchApiError && e.isConflict
          ? "The tracker file is open in Excel. Close it there, then try again."
          : e instanceof FletchApiError && e.isOffline
            ? "The job engine isn't running, so the tracker can't be updated. Start it, then try again."
            : "This job isn't in your tracker yet. Run a scan, then mark it as applied from the tracker."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#13263A]/40 p-4" onClick={close}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-title"
        onClick={(e) => e.stopPropagation()}
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        className="relative w-full max-w-lg rounded-[20px] bg-white p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="apply-title" className="m-0 text-[30px] font-extrabold leading-none">
              Apply to {job.company}
            </h2>
            <p className="m-0 mt-1.5 truncate" style={{ color: "var(--muted)" }} title={job.title}>
              {job.title}
            </p>
          </div>
          <button type="button" onClick={close} className="icon-btn !h-11 !w-11" aria-label="Close">
            <X size={18} aria-hidden />
          </button>
        </div>

        <ol className="my-5 list-decimal space-y-3 pl-5">
          <li>
            <p className="m-0 mb-2">Open the job post and apply on the company&apos;s site. Tailor your resume first if you haven&apos;t.</p>
            <a
              href={job.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpened(true)}
              className="btn-line min-h-[44px] no-underline"
            >
              Open the job post
            </a>
          </li>
          <li>
            <p className="m-0 mb-2">Once you&apos;ve sent it, record it so the tracker knows.</p>
            <button type="button" onClick={markApplied} disabled={saving} className="btn-ink min-h-[44px] disabled:opacity-60">
              {saving ? "Saving" : opened ? "I've applied" : "Mark as applied"}
            </button>
          </li>
        </ol>

        {error && (
          <p role="alert" className="m-0 rounded-xl border p-3" style={{ borderColor: "#D92D20", background: "#FEF3F2" }}>
            {error}
          </p>
        )}
      </motion.div>
    </div>
  );
};

export default ApplyModal;
