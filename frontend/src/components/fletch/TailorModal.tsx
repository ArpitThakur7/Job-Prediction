"use client";

import React, { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { fletchClient, FletchApiError, FletchJob, TailorResult } from "@/lib/fletchClient";
import { jobScore } from "@/lib/jobScore";
import AiReview from "@/components/score/AiReview";

interface TailorModalProps {
  job: FletchJob | null;
  isOpen: boolean;
  onClose: () => void;
}

export const TailorModal: React.FC<TailorModalProps> = ({ job, isOpen, onClose }) => {
  const [mode, setMode] = useState<"api" | "manual">("api");
  const [loading, setLoading] = useState(false);
  const [prepLoading, setPrepLoading] = useState(false);
  const [result, setResult] = useState<TailorResult | null>(null);
  const [manualPrompt, setManualPrompt] = useState<{ systemPrompt: string; jdText: string } | null>(null);
  const [manualInputJson, setManualInputJson] = useState("");
  const [prepStatus, setPrepStatus] = useState<{ filled?: string[]; notice?: string; needsReview?: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resumeMissing, setResumeMissing] = useState(false);
  const reduce = useReducedMotion();

  if (!isOpen || !job) return null;

  const handleRunTailor = async () => {
    setLoading(true);
    setError(null);
    setResumeMissing(false);
    setResult(null);

    try {
      if (mode === "manual") {
        const res = await fletchClient.tailorJob(job.url, { mode: "manual" });
        if (res.systemPrompt) {
          setManualPrompt({ systemPrompt: res.systemPrompt, jdText: res.jdText || "" });
        } else {
          setResult(res);
        }
      } else {
        const res = await fletchClient.tailorJob(job.url, { mode: "api" });
        if (!res.ok) throw new Error(res.error || "Tailoring failed");
        setResult(res);
      }
    } catch (err) {
      if (err instanceof FletchApiError && err.code === "RESUME_MISSING") setResumeMissing(true);
      else setError((err as Error).message || "Tailoring didn't finish. Try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleFinalizeManual = async () => {
    if (!manualInputJson.trim()) return;
    setLoading(true);
    setError(null);
    try {
      let parsed;
      try {
        parsed = JSON.parse(manualInputJson);
      } catch {
        throw new Error("That isn't valid JSON. Paste the whole object the chat returned, from the first { to the last }.");
      }
      const res = await fletchClient.tailorJob(job.url, { mode: "manual", manualJson: parsed });
      if (!res.ok) throw new Error(res.error || "The pasted resume couldn't be turned into a PDF.");
      setResult(res);
      setManualPrompt(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleLaunchPrep = async () => {
    setPrepLoading(true);
    setError(null);
    try {
      const res = await fletchClient.prepJob(job.url);
      if (!res.ok) throw new Error(res.error || "The application form didn't open.");
      setPrepStatus(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPrepLoading(false);
    }
  };

  const choice = (on: boolean) =>
    on ? { borderColor: "var(--ink)", background: "var(--page)", boxShadow: "inset 0 0 0 1px var(--ink)" } : { borderColor: "var(--rule)" };
  const review = result?.meta?.review;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#13263A]/40 p-4" onClick={() => !loading && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tailor-title"
        onClick={(e) => e.stopPropagation()}
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        className="relative my-8 w-full max-w-2xl rounded-[20px] bg-white p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b pb-4" style={{ borderColor: "var(--rule)" }}>
          <div className="min-w-0">
            <h2 id="tailor-title" className="m-0 text-[30px] font-extrabold leading-none">
              Tailor your resume
            </h2>
            <p className="m-0 mt-1.5 truncate" style={{ color: "var(--muted)" }} title={`${job.title} at ${job.company}`}>
              For {job.title} at {job.company}
            </p>
          </div>
          <button type="button" onClick={onClose} className="icon-btn !h-11 !w-11" aria-label="Close">
            <X size={18} aria-hidden />
          </button>
        </div>

        {!result && !manualPrompt && (
          <div className="my-5">
            <fieldset className="border-0 p-0">
              <legend className="mb-2 font-semibold">How to write it</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <button type="button" aria-pressed={mode === "api"} onClick={() => { setMode("api"); setError(null); }} className="rounded-xl border p-3 text-left" style={choice(mode === "api")}>
                  <b className="block font-semibold">Automatically</b>
                  <span className="text-[13px]" style={{ color: "var(--muted)" }}>
                    Uses your Anthropic or Gemini key. About two cents a resume.
                  </span>
                </button>
                <button type="button" aria-pressed={mode === "manual"} onClick={() => { setMode("manual"); setError(null); }} className="rounded-xl border p-3 text-left" style={choice(mode === "manual")}>
                  <b className="block font-semibold">With a free chat</b>
                  <span className="text-[13px]" style={{ color: "var(--muted)" }}>
                    Copy a prompt into any AI chat and paste its answer back.
                  </span>
                </button>
              </div>
            </fieldset>
            <p className="m-0 mt-4 text-[14px]" style={{ color: "var(--muted)" }}>
              The rewrite only uses what&apos;s in your resume and portfolio. It can reword and reorder to match the job, but it can&apos;t add employers, titles, dates or skills you don&apos;t have.
            </p>
          </div>
        )}

        {manualPrompt && (
          <div className="my-5 space-y-4">
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label htmlFor="manual-prompt" className="font-semibold">
                  1. Copy this prompt into a free AI chat
                </label>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(`${manualPrompt.systemPrompt}\n\n${manualPrompt.jdText}`)}
                  className="btn-line min-h-[40px] !py-1.5 text-[14px]"
                >
                  Copy prompt
                </button>
              </div>
              <textarea
                id="manual-prompt"
                readOnly
                value={`${manualPrompt.systemPrompt}\n\n${manualPrompt.jdText}`}
                className="h-32 w-full resize-none rounded-lg border p-2.5 font-mono text-[12px]"
                style={{ borderColor: "var(--rule)", background: "var(--page)" }}
              />
            </div>
            <div>
              <label htmlFor="manual-json" className="mb-2 block font-semibold">
                2. Paste the chat&apos;s answer here
              </label>
              <textarea
                id="manual-json"
                placeholder='{ "resume": {...}, "coverLetter": "...", "keywordReport": {...} }'
                value={manualInputJson}
                onChange={(e) => setManualInputJson(e.target.value)}
                className="h-28 w-full rounded-lg border p-2.5 font-mono text-[13px]"
                style={{ borderColor: "var(--rule)" }}
              />
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={() => setManualPrompt(null)} className="btn-line min-h-[44px]">
                Back
              </button>
              <button type="button" onClick={handleFinalizeManual} disabled={loading || !manualInputJson.trim()} className="btn-ink min-h-[44px] disabled:opacity-50">
                {loading ? "Making the PDF" : "Make the PDF"}
              </button>
            </div>
          </div>
        )}

        {result && result.meta && (
          <div className="my-5 space-y-5">
            <div>
              <h3 className="m-0 mb-1 text-[24px] font-extrabold leading-none">Your tailored resume is ready</h3>
              <p className="m-0" style={{ color: "var(--muted)" }}>
                {result.meta.pageCount === 1 ? "It fits on one page." : `It runs to ${result.meta.pageCount} pages; one page reads better for most roles.`}{" "}
                {result.meta.truthReport &&
                  (result.meta.truthReport.verified
                    ? "Every claim matches your resume."
                    : `${result.meta.truthReport.violations.length} claims that weren't in your resume were removed.`)}
              </p>
            </div>

            {(result.meta.keywordReport?.matched?.length > 0 || result.meta.keywordReport?.missing?.length > 0) && (
              <div className="grid gap-3 text-[14px] sm:grid-cols-2">
                {result.meta.keywordReport?.matched?.length > 0 && (
                  <div>
                    <b className="mb-1 block font-semibold">Job keywords your resume now covers</b>
                    <span style={{ color: "var(--muted)" }}>{result.meta.keywordReport.matched.join(", ")}</span>
                  </div>
                )}
                {result.meta.keywordReport?.missing?.length > 0 && (
                  <div>
                    <b className="mb-1 block font-semibold">Asked for, but not in your experience</b>
                    <span style={{ color: "var(--muted)" }}>{result.meta.keywordReport.missing.join(", ")}</span>
                  </div>
                )}
              </div>
            )}

            {review && (
              <div className="border-t pt-4" style={{ borderColor: "var(--rule)" }}>
                <AiReview url={job.url} ruleScore={jobScore(job)} initial={review} />
              </div>
            )}

            <div className="space-y-3 border-t pt-4" style={{ borderColor: "var(--rule)" }}>
              <h3 className="m-0 text-[22px] font-extrabold leading-none">Fill in the application form</h3>
              <p className="m-0 text-[14px]" style={{ color: "var(--muted)" }}>
                Opens the form in a browser window, fills in your details and attaches this PDF, then stops. It never presses submit: questions only you can answer, and the final submit, stay with you.
              </p>
              {prepStatus ? (
                <div role="status" className="rounded-xl border p-3 text-[14px]" style={{ borderColor: "var(--band-good)" }}>
                  <b className="block font-semibold">Filled in: {prepStatus.filled?.join(", ") || "your details"}</b>
                  {prepStatus.notice && <p className="m-0 mt-1">{prepStatus.notice}</p>}
                  {(prepStatus.needsReview?.length ?? 0) > 0 && <p className="m-0 mt-1">Still needs your answer: {prepStatus.needsReview?.join(", ")}</p>}
                </div>
              ) : (
                <button type="button" onClick={handleLaunchPrep} disabled={prepLoading} className="btn-ink min-h-[44px] disabled:opacity-60">
                  {prepLoading ? "Opening the form" : "Open and fill in the form"}
                </button>
              )}
            </div>
          </div>
        )}

        {resumeMissing && (
          <p role="alert" className="my-3 rounded-xl border p-3" style={{ borderColor: "var(--band-fair)", background: "#FFF6E6" }}>
            Upload your resume first, so there&apos;s something to tailor.{" "}
            <Link href="/analyzer" className="font-semibold underline underline-offset-4">
              Upload resume
            </Link>
          </p>
        )}
        {error && (
          <p role="alert" className="my-3 rounded-xl border p-3" style={{ borderColor: "#D92D20", background: "#FEF3F2" }}>
            {error}
          </p>
        )}

        {!result && !manualPrompt && (
          <div className="flex justify-end gap-3 border-t pt-4" style={{ borderColor: "var(--rule)" }}>
            <button type="button" onClick={onClose} className="btn-line min-h-[44px]">
              Close
            </button>
            <button type="button" onClick={handleRunTailor} disabled={loading} className="btn-ink min-h-[44px] disabled:opacity-60">
              {loading ? "Writing your resume" : "Tailor resume"}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
};

export default TailorModal;
