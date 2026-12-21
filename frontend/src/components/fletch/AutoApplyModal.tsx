"use client";

import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { fletchClient, FletchApiError, AutopilotItem, AutopilotRun, AutopilotSettings } from "@/lib/fletchClient";
import ContactsList from "./ContactsList";

interface AutoApplyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Preview = Awaited<ReturnType<typeof fletchClient.previewAutopilot>>["jobs"];

const STATE_LABEL: Record<AutopilotItem["state"], string> = {
  queued: "Waiting",
  tailoring: "Writing resume",
  opening: "Filling the form",
  ready: "Ready: check and submit",
  applied: "Applied",
  failed: "Couldn't prepare",
};

const errorText = (e: unknown) =>
  e instanceof FletchApiError && e.isOffline ? "The job engine isn't running. Start it, then try again." : e instanceof Error ? e.message : String(e);

/**
 * Prepares applications for your best-fit jobs: a resume for each, the form filled in its own
 * browser tab. You check each tab and click Submit yourself. Nothing is sent for you.
 */
export const AutoApplyModal: React.FC<AutoApplyModalProps> = ({ isOpen, onClose }) => {
  const reduce = useReducedMotion();
  const [settings, setSettings] = useState<AutopilotSettings | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [run, setRun] = useState<AutopilotRun | null>(null);
  const [showRun, setShowRun] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    Promise.all([fletchClient.getAutopilotSettings(), fletchClient.getAutopilotStatus(), fletchClient.previewAutopilot()])
      .then(([s, r, p]) => {
        setSettings(s.settings);
        setRun(r);
        setShowRun(r.items.length > 0);
        setPreview(p.jobs);
      })
      .catch((e) => setError(errorText(e)));
  }, [isOpen]);

  // Poll while preparing, and while tabs wait for a submit, so "Applied" shows up on its own.
  const waiting = !!run && (run.running || run.items.some((i) => i.state === "ready"));
  useEffect(() => {
    if (!isOpen || !showRun || !waiting) return;
    const t = setInterval(() => fletchClient.getAutopilotStatus().then(setRun).catch(() => {}), 2000);
    return () => clearInterval(t);
  }, [isOpen, showRun, waiting]);

  if (!isOpen) return null;

  const update = (patch: Partial<AutopilotSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await fletchClient.saveAutopilotSettings(next);
        setPreview((await fletchClient.previewAutopilot()).jobs);
      } catch (e) {
        setError(errorText(e));
      }
    }, 400);
  };

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      if (settings) await fletchClient.saveAutopilotSettings(settings);
      setRun(await fletchClient.startAutopilot());
      setShowRun(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setStarting(false);
    }
  };

  const markApplied = async (url: string) => {
    try {
      await fletchClient.markAutopilotApplied(url);
      setRun(await fletchClient.getAutopilotStatus());
    } catch (e) {
      setError(errorText(e));
    }
  };

  const close = () => {
    setError(null);
    onClose();
  };

  const field = "rounded-lg border bg-white px-3 py-2 text-[15px]";
  const fieldStyle = { borderColor: "var(--rule)" };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#13263A]/40 p-4" onClick={close}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="autoapply-title"
        onClick={(e) => e.stopPropagation()}
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-[20px] bg-white"
      >
        <header className="flex items-start justify-between gap-4 p-6 pb-3">
          <div>
            <h2 id="autoapply-title" className="m-0 text-[30px] font-extrabold leading-none">
              Auto-apply
            </h2>
            <p className="m-0 mt-1.5" style={{ color: "var(--muted)" }}>
              Each form opens filled in its own tab. You check it and click Submit.
            </p>
          </div>
          <button type="button" onClick={close} className="icon-btn !h-11 !w-11" aria-label="Close">
            <X size={18} aria-hidden />
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 pb-6">
          {error && (
            <p role="alert" className="m-0 rounded-xl border p-3" style={{ borderColor: "#D92D20", background: "#FEF3F2" }}>
              {error}
            </p>
          )}

          {!showRun && settings && (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="flex flex-col gap-1 font-semibold">
                  Lowest fit score
                  <input type="number" min={0} max={100} value={settings.minScore} onChange={(e) => update({ minScore: Number(e.target.value) })} className={field} style={fieldStyle} />
                </label>
                <label className="flex flex-col gap-1 font-semibold">
                  Jobs per run
                  <input type="number" min={1} max={50} value={settings.maxJobs} onChange={(e) => update({ maxJobs: Number(e.target.value) })} className={field} style={fieldStyle} />
                </label>
                <label className="flex flex-col gap-1 font-semibold">
                  Most per company
                  <input type="number" min={1} max={10} value={settings.maxPerCompany} onChange={(e) => update({ maxPerCompany: Number(e.target.value) })} className={field} style={fieldStyle} />
                </label>
              </div>

              <fieldset className="m-0 space-y-2 border-0 p-0">
                <legend className="mb-1 font-semibold">Resume</legend>
                <label className="flex min-h-[36px] items-start gap-2">
                  <input type="radio" name="resumeMode" checked={settings.resumeMode === "tailored"} onChange={() => update({ resumeMode: "tailored" })} className="mt-1" />
                  <span>
                    A new resume for each job
                    <span className="block text-[14px]" style={{ color: "var(--muted)" }}>
                      Rewritten from your resume to fit each post. Needs an AI key in engine/.env.
                    </span>
                  </span>
                </label>
                <label className="flex min-h-[36px] items-start gap-2">
                  <input type="radio" name="resumeMode" checked={settings.resumeMode === "master"} onChange={() => update({ resumeMode: "master" })} className="mt-1" />
                  <span>
                    My resume as it is
                    <span className="block text-[14px]" style={{ color: "var(--muted)" }}>
                      Uploads engine/data/resume/resume.pdf to every job.
                    </span>
                  </span>
                </label>
              </fieldset>

              <div className="space-y-2">
                <label className="flex min-h-[36px] items-center gap-2">
                  <input type="checkbox" checked={settings.attachCoverLetter} disabled={settings.resumeMode === "master"} onChange={(e) => update({ attachCoverLetter: e.target.checked })} />
                  Attach a cover letter written for each job
                </label>
                <label className="flex min-h-[36px] items-center gap-2">
                  <input type="checkbox" checked={settings.knownAtsOnly} onChange={(e) => update({ knownAtsOnly: e.target.checked })} />
                  Only forms it can fill (Greenhouse, Lever, Ashby)
                </label>
                <label className="flex min-h-[36px] items-center gap-2">
                  <input type="checkbox" checked={settings.findContacts} onChange={(e) => update({ findContacts: e.target.checked })} />
                  Find hiring contacts for each company
                </label>
              </div>

              <label className="flex flex-col gap-1 font-semibold">
                Skip these companies
                <input
                  type="text"
                  placeholder="Comma separated"
                  defaultValue={settings.skipCompanies.join(", ")}
                  onChange={(e) => update({ skipCompanies: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
                  className={`${field} font-normal`}
                  style={fieldStyle}
                />
              </label>

              <section className="space-y-2">
                <h3 className="m-0 font-sans text-[16px] font-semibold">
                  {preview === null ? "Checking your jobs" : preview.length ? `${preview.length} ${preview.length === 1 ? "job" : "jobs"} will be prepared` : "No jobs match these settings"}
                </h3>
                {!!preview?.length && (
                  <ul className="m-0 list-none space-y-1 p-0 text-[15px]">
                    {preview.map((j) => (
                      <li key={j.url} className="flex gap-3">
                        <span className="w-9 shrink-0 font-semibold tabular-nums">{j.score}</span>
                        <span className="min-w-0 truncate">
                          {j.title} <span style={{ color: "var(--muted)" }}>at {j.company}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <button type="button" onClick={start} disabled={starting || !preview?.length} className="btn-ink min-h-[48px] w-full justify-center disabled:opacity-50">
                {starting ? "Starting" : `Prepare ${preview?.length || 0} ${preview?.length === 1 ? "application" : "applications"}`}
              </button>
            </>
          )}

          {showRun && run && (
            <>
              <p className="m-0" aria-live="polite">
                {run.running
                  ? `Preparing ${run.items.filter((i) => i.state !== "queued").length} of ${run.items.length}. Tabs open in a browser window as each one is ready.`
                  : run.items.length && run.items.every((i) => i.state === "failed")
                    ? "None could be prepared. The reason is under each job."
                    : run.items.length
                    ? "Done. Check each tab, answer what's left, then click Submit there. Applied jobs are recorded on their own."
                    : "No new jobs matched your settings."}
              </p>
              <ul className="m-0 list-none space-y-3 p-0">
                {run.items.map((item) => (
                  <li key={item.url} className="rounded-xl border p-4" style={{ borderColor: "var(--rule)" }}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="m-0 truncate font-semibold">{item.title}</p>
                        <p className="m-0 text-[14px]" style={{ color: "var(--muted)" }}>
                          {item.company} · fit {item.score}
                        </p>
                      </div>
                      <span
                        className="shrink-0 rounded-full px-2.5 py-0.5 text-[13px] font-semibold"
                        style={{ background: item.state === "failed" ? "#FEF3F2" : item.state === "applied" ? "#ECFDF3" : "var(--page)" }}
                      >
                        {STATE_LABEL[item.state]}
                      </span>
                    </div>
                    {item.error && <p className="m-0 mt-2 text-[14px]" style={{ color: "#D92D20" }}>{item.error}</p>}
                    {!!item.filled?.length && (
                      <p className="m-0 mt-2 text-[14px]">Filled: {item.filled.join(", ")}</p>
                    )}
                    {!!item.needsReview?.length && (
                      <p className="m-0 mt-1 text-[14px]">Answer yourself: {item.needsReview.slice(0, 6).join(", ")}{item.needsReview.length > 6 ? ` and ${item.needsReview.length - 6} more` : ""}</p>
                    )}
                    {(item.state === "ready" || item.state === "applied") && (
                      <details className="mt-2">
                        <summary className="min-h-[36px] cursor-pointer py-1.5 font-semibold">Hiring contacts</summary>
                        <ContactsList key={item.contacts ? "found" : "none"} jobUrl={item.url} initial={item.contacts} />
                      </details>
                    )}
                    {item.state === "ready" && (
                      <button type="button" onClick={() => markApplied(item.url)} className="btn-line mt-2 min-h-[40px]">
                        I submitted it
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {!run.running && (
                <button type="button" onClick={() => setShowRun(false)} className="btn-line min-h-[44px]">
                  Change settings or run again
                </button>
              )}
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
};

export default AutoApplyModal;
