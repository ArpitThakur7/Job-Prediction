"use client";

import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { fletchClient, FletchApiError, AutopilotItem, AutopilotRun, AutopilotSettings } from "@/lib/fletchClient";
import ContactsList from "./ContactsList";
import FormQuestion from "./FormQuestion";

interface AutoApplyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Preview = Awaited<ReturnType<typeof fletchClient.previewAutopilot>>;

const STATE_LABEL: Record<AutopilotItem["state"], string> = {
  queued: "Waiting",
  tailoring: "Writing resume",
  writing: "Waiting for a draft",
  answers: "Needs your answer",
  opening: "Filling the form",
  ready: "Ready: check and submit",
  applied: "Applied",
  failed: "Couldn't prepare",
  skipped: "Skipped",
};

// What needs the user comes first.
const ORDER: AutopilotItem["state"][] = ["answers", "ready", "opening", "tailoring", "queued", "writing", "failed", "applied", "skipped"];
const SKIP_REASON = { closed: "Closed", "below-score": "Scored lower on the full post", experience: "Asks for experience" };
const AGENT_PROMPT = "prepare my applications";

const errorText = (e: unknown) =>
  e instanceof FletchApiError && e.isOffline ? "The job engine isn't running. Start it, then try again." : e instanceof Error ? e.message : String(e);

/**
 * Prepares applications for your best-fit jobs: a resume for each, the form filled in its own
 * browser tab. Questions only you can answer are asked here first. You check each tab and click
 * Submit yourself. Nothing is sent for you.
 */
export const AutoApplyModal: React.FC<AutoApplyModalProps> = ({ isOpen, onClose }) => {
  const reduce = useReducedMotion();
  const [settings, setSettings] = useState<AutopilotSettings | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [run, setRun] = useState<AutopilotRun | null>(null);
  const [showRun, setShowRun] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    Promise.all([fletchClient.getAutopilotSettings(), fletchClient.getAutopilotStatus(), fletchClient.previewAutopilot()])
      .then(([s, r, p]) => {
        setSettings(s.settings);
        setRun(r);
        setShowRun(r.items.length > 0);
        setPreview(p);
      })
      .catch((e) => setError(errorText(e)));
  }, [isOpen]);

  // Poll while preparing, and while tabs wait for a submit, so "Applied" shows up on its own.
  const waiting = !!run && (run.running || run.items.some((i) => ["writing", "answers", "ready"].includes(i.state)));
  useEffect(() => {
    if (!isOpen || !showRun || !waiting) return;
    const t = setInterval(() => fletchClient.getAutopilotStatus().then(setRun).catch(() => {}), 2000);
    return () => clearInterval(t);
  }, [isOpen, showRun, waiting]);

  // Focus moves in on open and back to the button on close; Escape closes.
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  if (!isOpen) return null;

  const update = (patch: Partial<AutopilotSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        await fletchClient.saveAutopilotSettings(next);
        setPreview(await fletchClient.previewAutopilot());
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

  /** Runs an action that returns the new run, and shows its error if it fails. */
  const act = async (action: Promise<AutopilotRun>) => {
    try {
      setRun(await action);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const items = run ? [...run.items].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)) : [];
  const count = (state: AutopilotItem["state"]) => items.filter((i) => i.state === state).length;

  const close = () => {
    setError(null);
    onClose();
  };

  const field = "rounded-lg border bg-white px-3 py-2 text-[15px]";
  const fieldStyle = { borderColor: "var(--rule)" };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#13263A]/40 p-4" onClick={close}>
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        style={{ outline: "none" }}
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

              <fieldset className="space-y-2 border-0 p-0">
                <legend className="mb-1 font-semibold">Resume</legend>
                <label className="flex min-h-[36px] items-start gap-2">
                  <input type="radio" name="resumeMode" checked={settings.resumeMode === "tailored"} onChange={() => update({ resumeMode: "tailored" })} className="mt-1" />
                  <span>
                    A new resume for each job
                    <span className="block text-[14px]" style={{ color: "var(--muted)" }}>
                      Rewritten from your resume to fit each post, with a cover letter and drafts for the form&apos;s questions.
                    </span>
                  </span>
                </label>
                <label className="flex min-h-[36px] items-start gap-2">
                  <input type="radio" name="resumeMode" checked={settings.resumeMode === "master"} onChange={() => update({ resumeMode: "master" })} className="mt-1" />
                  <span>
                    My resume as it is
                    <span className="block text-[14px]" style={{ color: "var(--muted)" }}>
                      Uploads engine/data/resume/resume.pdf, or the closest CV in your Job Hunt folder. No AI needed.
                    </span>
                  </span>
                </label>
              </fieldset>

              {settings.resumeMode === "tailored" && (
                <fieldset className="space-y-2 border-0 p-0">
                  <legend className="mb-1 font-semibold">Who writes them</legend>
                  <label className="flex min-h-[36px] items-center gap-2">
                    <input type="radio" name="writer" checked={settings.writer === "agent"} onChange={() => update({ writer: "agent" })} />
                    Claude Code or Antigravity
                  </label>
                  <label className="flex min-h-[36px] items-center gap-2">
                    <input type="radio" name="writer" checked={settings.writer === "api"} onChange={() => update({ writer: "api" })} />
                    An AI key in engine/.env
                  </label>
                </fieldset>
              )}

              <label className="flex flex-col gap-1 font-semibold">
                Where you can work
                <input
                  type="text"
                  placeholder="India, remote"
                  aria-describedby="autoapply-places"
                  defaultValue={settings.locations.join(", ")}
                  onChange={(e) => update({ locations: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })}
                  className={`${field} font-normal`}
                  style={fieldStyle}
                />
                <span id="autoapply-places" className="text-[14px] font-normal" style={{ color: "var(--muted)" }}>
                  Comma separated. Empty means anywhere. &ldquo;Remote&rdquo; leaves out remote jobs tied to another country.
                </span>
              </label>

              <div className="space-y-2">
                <label className="flex min-h-[36px] items-center gap-2">
                  <input type="checkbox" checked={settings.entryLevelOnly} onChange={(e) => update({ entryLevelOnly: e.target.checked })} />
                  Only entry-level jobs (under 2 years of experience)
                </label>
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
                  {preview === null ? "Checking your jobs" : preview.jobs.length ? `${preview.jobs.length} ${preview.jobs.length === 1 ? "job matches" : "jobs match"}` : "No jobs match these settings"}
                </h3>
                {preview && !preview.jobs.length && preview.best && (
                  <p className="m-0 text-[15px]">
                    The best one left scores {preview.best.score}: {preview.best.title} at {preview.best.company}. Lower the score to include it.
                  </p>
                )}
                {!!preview?.jobs.length && (
                  <ul className="m-0 list-none space-y-1 p-0 text-[15px]">
                    {preview.jobs.map((j) => (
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

              <button type="button" onClick={start} disabled={starting || !preview?.jobs.length} className="btn-ink min-h-[48px] w-full justify-center disabled:opacity-50">
                {starting ? "Starting" : `Prepare ${preview?.jobs.length || 0} ${preview?.jobs.length === 1 ? "application" : "applications"}`}
              </button>
            </>
          )}

          {showRun && run && (
            <>
              <p aria-live="polite">
                {run.selecting
                  ? "Reading the full job posts. This can take a few minutes."
                  : run.error
                    ? `Couldn't choose jobs: ${run.error}`
                    : !items.length
                      ? "No new jobs matched your settings."
                      : count("answers")
                        ? `${count("answers")} ${count("answers") === 1 ? "job needs" : "jobs need"} your answer.`
                        : count("ready")
                          ? "Check each open tab, finish what's left, then click Submit there. Applied jobs are recorded on their own."
                          : run.running
                            ? "Preparing. A tab opens as each form is filled."
                            : count("writing")
                              ? "Waiting for drafts."
                              : "Nothing left to do here."}
              </p>

              {!!count("writing") && (
                <div className="rounded-xl p-4" style={{ background: "var(--page)" }}>
                  <p className="m-0">
                    {count("writing")} {count("writing") === 1 ? "job is" : "jobs are"} waiting to be written. Double-click <b>apply.bat</b> in the project folder to use Claude Code, or open the folder in Antigravity and type:
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <code className="rounded-lg bg-white px-3 py-2">{AGENT_PROMPT}</code>
                    <button
                      type="button"
                      onClick={() => navigator.clipboard.writeText(AGENT_PROMPT).then(() => setCopied(true), () => setError("Couldn't copy. Select the text instead."))}
                      className="btn-line min-h-[44px]"
                    >
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              )}

              <ul className="m-0 list-none space-y-3 p-0">
                {items.map((item) => (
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
                    {item.state === "answers" && !!item.ask?.length && (
                      <div className="mt-3 space-y-5">
                        {item.ask.map((ask) => (
                          <FormQuestion key={ask.question.id} ask={ask} onAnswer={(value) => act(fletchClient.answerAutopilot(item.url, ask.question.id, value))} />
                        ))}
                        <p className="m-0 text-[14px]" style={{ color: "var(--muted)" }}>
                          Answers about you are saved for the next form that asks the same thing.
                        </p>
                      </div>
                    )}
                    {!!item.filled?.length && (
                      <p className="m-0 mt-2 text-[14px]">Filled: {item.filled.join(", ")}</p>
                    )}
                    {!!item.needsReview?.length && (
                      <p className="m-0 mt-1 text-[14px]">Answer yourself: {item.needsReview.slice(0, 6).join(", ")}{item.needsReview.length > 6 ? ` and ${item.needsReview.length - 6} more` : ""}</p>
                    )}
                    {item.state === "ready" && !!item.answers?.length && (
                      <details className="mt-2">
                        <summary className="min-h-[36px] cursor-pointer py-1.5 font-semibold">Read these answers before you submit</summary>
                        <dl className="m-0 space-y-2 text-[14px]">
                          {item.answers.map((a) => (
                            <div key={a.label}>
                              <dt className="font-semibold">
                                {a.label}
                                <span className="font-normal" style={{ color: "var(--muted)" }}> · {a.from === "draft" ? "written by AI" : a.from === "you" ? "your answer" : "from your profile"}</span>
                              </dt>
                              <dd className="m-0 whitespace-pre-wrap">{([] as string[]).concat(a.answer).join(", ")}</dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                    {(item.state === "ready" || item.state === "applied") && (
                      <details className="mt-2">
                        <summary className="min-h-[36px] cursor-pointer py-1.5 font-semibold">Hiring contacts</summary>
                        <ContactsList key={item.contacts ? "found" : "none"} jobUrl={item.url} initial={item.contacts} />
                      </details>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {item.state === "ready" && (
                        <button type="button" onClick={() => markApplied(item.url)} className="btn-line mt-2 min-h-[44px]">
                          I submitted it
                        </button>
                      )}
                      {(item.state === "ready" || item.state === "failed") && (
                        <button type="button" onClick={() => act(fletchClient.updateAutopilotJob("open", item.url))} className="btn-line mt-2 min-h-[44px]">
                          {item.state === "ready" ? "Open the form again" : "Try again"}
                        </button>
                      )}
                      {["answers", "writing", "ready", "failed"].includes(item.state) && (
                        <button type="button" onClick={() => act(fletchClient.updateAutopilotJob("skip", item.url))} className="btn-line mt-2 min-h-[44px]">
                          Skip this job
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {!!run.skipped?.length && (
                <details>
                  <summary className="min-h-[36px] cursor-pointer py-1.5 font-semibold">
                    {run.skipped.length} left out after reading the full post
                  </summary>
                  <ul className="m-0 list-none space-y-1 p-0 text-[14px]">
                    {run.skipped.map((j) => (
                      <li key={j.url}>
                        {j.title} at {j.company}: {SKIP_REASON[j.reason]}{j.reason === "below-score" ? ` (${j.score})` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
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
