"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import JobCity from "@/components/city/JobCity";
import TallestList from "@/components/city/TallestList";
import { jobDetailHref, type CityJob } from "@/components/city/cityLayout";
import ScanModal from "@/components/fletch/ScanModal";
import { useApp } from "@/context/AppContext";
import { fletchClient, type ApplicationRecord, type FletchJob } from "@/lib/fletchClient";
import { bandBadgeStyle, bandFor, jobScore } from "@/lib/jobScore";

const STAGES: { key: ApplicationRecord["status"]; label: string }[] = [
  { key: "prepared", label: "Prepared" },
  { key: "applied", label: "Applied" },
  { key: "interview", label: "Interview" },
  { key: "offer", label: "Offer" },
];

type Rescore = { running: boolean; done: number; total: number };

export default function Dashboard() {
  const { user } = useApp();
  const [jobs, setJobs] = useState<FletchJob[] | null>(null);
  const [apps, setApps] = useState<ApplicationRecord[]>([]);
  const [offline, setOffline] = useState(false);
  const [focused, setFocused] = useState<string | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [rescore, setRescore] = useState<Rescore | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    fletchClient
      .getJobs({ mode: "global", limit: 200 })
      .then((d) => {
        if (!live) return;
        setJobs(((d.jobs || []) as FletchJob[]).filter((j) => !j.blocked));
        // The Next.js fallback serves the last saved scan when the engine is down.
        setOffline(d.engineOnline === false);
      })
      .catch(() => {
        if (!live) return;
        setJobs([]);
        setOffline(true);
      });
    fletchClient
      .getApplications()
      .then((d) => live && setApps(Object.values(d.sheets || {}).flat()))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [reload]);

  // While the engine rescores jobs for a new resume, poll its progress and reload when it finishes.
  useEffect(() => {
    let live = true;
    let wasRunning = false;
    const tick = () =>
      fletchClient
        .getRescoreStatus()
        .then((s) => {
          if (!live) return;
          setRescore(s.running ? s : null);
          if (wasRunning && !s.running) setReload((n) => n + 1);
          wasRunning = s.running;
        })
        .catch(() => live && setRescore(null));
    tick();
    const id = setInterval(tick, 2000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);

  const city: CityJob[] = useMemo(
    () => (jobs || []).map((j) => ({ url: j.url, company: j.company || "Company", title: j.title || "Role", score: jobScore(j) })),
    [jobs]
  );
  const ranked = useMemo(() => [...city].sort((a, b) => b.score - a.score), [city]);
  const strong = ranked.filter((j) => j.score >= 75).length;
  const basic = (jobs || []).some((j) => j.scoreSource === "basic");
  const firstName = user?.full_name?.split(" ")[0];

  return (
    <div className="mx-auto max-w-[1180px] space-y-8 pb-16">
      {rescore && (
        <p role="status" className="rounded-xl border px-4 py-3 text-[15px]" style={{ borderColor: "var(--rule)", background: "var(--panel)" }}>
          Updating scores for your new resume ({rescore.done} of {rescore.total})
        </p>
      )}
      {basic && !rescore && (
        <p className="rounded-xl border px-4 py-3 text-[15px]" style={{ borderColor: "var(--rule)", background: "var(--panel)", color: "var(--muted)" }}>
          Some scores are basic scores because the scoring service was offline. They update on their own once it&apos;s back.
        </p>
      )}

      <section aria-labelledby="your-city" className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="relative overflow-hidden rounded-[20px] border" style={{ borderColor: "var(--rule)", background: "#F3F7FA" }}>
          <h2 id="your-city" className="absolute left-5 top-4 z-10 m-0 text-[28px] font-extrabold leading-none">
            {firstName ? `${firstName}'s city` : "Your city"}
          </h2>
          {jobs && jobs.length > 0 ? (
            <JobCity jobs={city} variant="compact" focusedUrl={focused} onHover={setFocused} className="h-[360px]" />
          ) : (
            <div className="grid h-[360px] place-items-center px-6 text-center">
              <div>
                <p className="m-0 mb-4 max-w-[36ch]" style={{ color: "var(--muted)" }}>
                  {jobs === null
                    ? "Loading your jobs."
                    : offline
                      ? "The job engine isn't running and there's no saved scan yet. Start the engine, then refresh."
                      : "No jobs yet. Run a scan and every job that fits becomes a tower here."}
                </p>
                {jobs !== null && !offline && (
                  <button type="button" onClick={() => setScanOpen(true)} className="btn-ink min-h-[44px]">
                    Run your first scan
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <aside aria-labelledby="tallest" className="rounded-[20px] border p-5" style={{ borderColor: "var(--rule)", background: "var(--panel)" }}>
          <h2 id="tallest" className="m-0 mb-1 text-[24px] font-extrabold leading-none">
            Tallest towers
          </h2>
          <p className="m-0 mb-3 text-[14px]" style={{ color: "var(--muted)" }}>
            {ranked.length} {ranked.length === 1 ? "job" : "jobs"} scanned, {strong} strong {strong === 1 ? "match" : "matches"}
          </p>
          {ranked.length > 0 ? (
            <TallestList jobs={ranked} focusedUrl={focused} onFocusUrl={setFocused} />
          ) : (
            <p className="m-0 text-[14px]" style={{ color: "var(--muted)" }}>
              Your best matches will be listed here.
            </p>
          )}
          <Link href="/jobs" className="mt-3 inline-block min-h-[44px] py-2 font-semibold underline underline-offset-4">
            Open the job feed
          </Link>
        </aside>
      </section>

      <section aria-labelledby="applications">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 id="applications" className="m-0 text-[32px] font-extrabold leading-none">
            Your applications
          </h2>
          <Link href="/applications" className="font-semibold underline underline-offset-4">
            Open the tracker
          </Link>
        </div>
        <ul className="m-0 grid list-none grid-cols-2 border-t-2 p-0 sm:grid-cols-4" style={{ borderColor: "var(--ink)" }}>
          {STAGES.map((s) => (
            <li key={s.key} className="border-b py-4 pr-4" style={{ borderColor: "var(--rule)" }}>
              <span className="block font-display text-[44px] font-black leading-none tabular">{apps.filter((a) => a.status === s.key).length}</span>
              <span style={{ color: "var(--muted)" }}>{s.label}</span>
            </li>
          ))}
        </ul>
      </section>

      {ranked.length > 5 && (
        <section aria-labelledby="more-matches">
          <h2 id="more-matches" className="m-0 mb-3 text-[32px] font-extrabold leading-none">
            Next best matches
          </h2>
          <ul className="m-0 list-none border-t-2 p-0" style={{ borderColor: "var(--ink)" }}>
            {ranked.slice(5, 12).map((j) => (
              <li key={j.url} className="border-b" style={{ borderColor: "var(--rule)" }}>
                <Link href={jobDetailHref(j.url)} className="grid min-h-[56px] grid-cols-[auto_1fr] items-center gap-4 py-3 no-underline" title={`${j.company}: ${j.title}`}>
                  <span className="w-11 rounded py-1 text-center font-display text-[18px] font-extrabold leading-none" style={bandBadgeStyle(bandFor(j.score))}>
                    {Math.round(j.score)}
                  </span>
                  <span className="min-w-0">
                    <b className="block truncate font-semibold">{j.title}</b>
                    <span className="block truncate text-[14px]" style={{ color: "var(--muted)" }}>
                      {j.company}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ScanModal isOpen={scanOpen} onClose={() => setScanOpen(false)} onScanComplete={() => setReload((n) => n + 1)} />
    </div>
  );
}
