"use client";

import React, { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { salvoClient, SalvoApiError } from "@/lib/salvoClient";

interface ScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanComplete?: () => void;
}

export const ScanModal: React.FC<ScanModalProps> = ({ isOpen, onClose, onScanComplete }) => {
  const [mode, setMode] = useState<"global" | "india">("global");
  const [scanning, setScanning] = useState(false);
  const [currentSource, setCurrentSource] = useState("");
  const [progress, setProgress] = useState(0);
  const [totalSources, setTotalSources] = useState(1);
  const [completedCount, setCompletedCount] = useState(0);
  const [foundJobs, setFoundJobs] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);
  const [finishedStats, setFinishedStats] = useState<{ total?: number; title?: number; location?: number; experience?: number; kept?: number } | null>(null);

  const [problem, setProblem] = useState<"" | "PROFILE_MISSING" | "OFFLINE">("");
  const reduce = useReducedMotion();

  const startScan = async () => {
    setScanning(true);
    setLogs([]);
    setProblem("");
    setFinishedStats(null);
    setProgress(0);
    setFoundJobs(0);

    try {
      const res = await salvoClient.startScan(mode);
      if (!res.scanId) throw new Error(res.error || "The scan didn't start.");

      salvoClient.createScanStream(
        res.scanId,
        (data) => {
          if (data.type === "start") {
            setTotalSources(data.totalSources || 1);
            setLogs((prev) => [...prev, `Checking ${data.totalSources} job boards.`]);
          } else if (data.type === "source") {
            setCurrentSource(data.source);
            setCompletedCount(data.completed);
            setProgress(Math.round((data.completed / data.total) * 100));
            setFoundJobs(data.jobsCount);
          } else if (data.type === "filtering") {
            setLogs((prev) => [...prev, `Filtering and scoring ${data.rawCount} postings.`]);
          } else if (data.type === "done") {
            setScanning(false);
            setFinishedStats(data.stats);
            setLogs((prev) => [...prev, `Done. ${data.totalJobs} jobs added to your feed and tracker.`]);
            if (onScanComplete) onScanComplete();
          } else if (data.type === "error") {
            setScanning(false);
            setLogs((prev) => [...prev, `The scan stopped: ${data.error}`]);
          }
        },
        () => setScanning(false)
      );
    } catch (err) {
      setScanning(false);
      if (err instanceof SalvoApiError && err.code === "PROFILE_MISSING") setProblem("PROFILE_MISSING");
      else if (err instanceof SalvoApiError && err.isOffline) setProblem("OFFLINE");
      else setLogs((prev) => [...prev, `The scan didn't start: ${err instanceof Error ? err.message : String(err)}`]);
    }
  };

  const modes = [
    { id: "global" as const, name: "Global and remote", text: "Remote roles open worldwide" },
    { id: "india" as const, name: "India", text: "Onsite, hybrid and remote roles in India" },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#13263A]/40 p-4" onClick={() => !scanning && onClose()}>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scan-title"
            onClick={(e) => e.stopPropagation()}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="relative w-full max-w-lg rounded-[20px] bg-white p-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="scan-title" className="m-0 text-[30px] font-extrabold leading-none">
                  Scan job boards
                </h2>
                <p className="m-0 mt-1.5" style={{ color: "var(--muted)" }}>
                  Checks over 130 public job boards and scores every opening against your resume.
                </p>
              </div>
              {!scanning && (
                <button type="button" onClick={onClose} className="icon-btn !h-11 !w-11" aria-label="Close">
                  <X size={18} aria-hidden />
                </button>
              )}
            </div>

            <fieldset className="my-5 border-0 p-0">
              <legend className="mb-2 font-semibold">Where to look</legend>
              <div className="grid grid-cols-2 gap-3">
                {modes.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={scanning}
                    aria-pressed={mode === m.id}
                    onClick={() => setMode(m.id)}
                    className="rounded-xl border p-3 text-left transition-colors disabled:opacity-60"
                    style={mode === m.id ? { borderColor: "var(--ink)", background: "var(--page)", boxShadow: "inset 0 0 0 1px var(--ink)" } : { borderColor: "var(--rule)" }}
                  >
                    <b className="block font-semibold">{m.name}</b>
                    <span className="text-[13px]" style={{ color: "var(--muted)" }}>
                      {m.text}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>

            {scanning && (
              <div className="my-5" role="status">
                <div className="mb-2 flex items-center justify-between text-[14px]">
                  <span className="truncate">Checking {currentSource || "the first board"}</span>
                  <span className="font-semibold tabular">{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full" style={{ background: "var(--rule)" }}>
                  <div className="h-full origin-left rounded-full" style={{ transform: `scaleX(${progress / 100})`, background: "var(--band-strong)", transition: "transform 300ms var(--ease-out)" }} />
                </div>
                <p className="m-0 mt-2 text-[13px] tabular" style={{ color: "var(--muted)" }}>
                  {completedCount} of {totalSources} boards, {foundJobs} postings found
                </p>
              </div>
            )}

            {finishedStats && (
              <dl className="my-4 grid grid-cols-3 gap-2 border-y py-3 text-center" style={{ borderColor: "var(--rule)" }}>
                {[
                  ["Postings checked", finishedStats.total],
                  ["Filtered out", (finishedStats.title || 0) + (finishedStats.location || 0) + (finishedStats.experience || 0)],
                  ["Kept", finishedStats.kept],
                ].map(([label, n]) => (
                  <div key={label as string}>
                    <dd className="m-0 font-display text-[30px] font-black leading-none tabular">{n as number}</dd>
                    <dt className="text-[13px]" style={{ color: "var(--muted)" }}>
                      {label as string}
                    </dt>
                  </div>
                ))}
              </dl>
            )}

            {problem === "PROFILE_MISSING" && (
              <p role="alert" className="my-4 rounded-xl border p-3" style={{ borderColor: "var(--band-fair)", background: "#FFF6E6" }}>
                Set up your job preferences first, so the scan knows which roles and places to look for.{" "}
                <Link href="/settings/salvo" className="font-semibold underline underline-offset-4">
                  Set up preferences
                </Link>
              </p>
            )}
            {problem === "OFFLINE" && (
              <p role="alert" className="my-4 rounded-xl border p-3" style={{ borderColor: "var(--rule)" }}>
                The job engine isn&apos;t running. Start it, then try again.
              </p>
            )}

            {logs.length > 0 && (
              <ul className="mb-4 max-h-28 list-none space-y-1 overflow-y-auto p-0 text-[14px]" style={{ color: "var(--muted)" }} aria-live="polite">
                {logs.map((log, i) => (
                  <li key={i}>{log}</li>
                ))}
              </ul>
            )}

            <div className="flex justify-end gap-3 pt-2">
              {!scanning ? (
                <>
                  <button type="button" onClick={onClose} className="btn-line min-h-[44px]">
                    Close
                  </button>
                  <button type="button" onClick={startScan} className="btn-ink min-h-[44px]">
                    Start scan
                  </button>
                </>
              ) : (
                <span className="text-[14px]" style={{ color: "var(--muted)" }}>
                  Scanning. This takes a minute or two.
                </span>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default ScanModal;
