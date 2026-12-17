"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import JobCity from "@/components/city/JobCity";
import TallestList from "@/components/city/TallestList";
import { DEMO_JOBS, type CityJob } from "@/components/city/cityLayout";
import { Marquee } from "@/components/ui/marquee";
import { salvoClient, type SalvoJob } from "@/lib/salvoClient";
import { bandBadgeStyle, bandColor, bandFor, jobScore } from "@/lib/jobScore";

const KEY = [
  { band: "strong", label: "Strong, 75 and up" },
  { band: "good", label: "Good, 60 to 74" },
  { band: "fair", label: "Fair, 50 to 59" },
  { band: "below", label: "Below 50" },
] as const;

const STOPS = [
  { name: "Upload", text: "We count your experience from the dates of your jobs and internships. Your age and your degree years never count." },
  { name: "Scan and score", text: "Open roles get a score from 0 to 100, with the parts listed: skills, experience gap, location and seniority." },
  { name: "Tailor and apply", text: "Pick a job and get a resume rewritten for it, built only from what's already in yours." },
];

const DIRECTORY = [
  { name: "Job feed", where: "Jobs", href: "/jobs", text: "Every scanned role with its score, and which skills matched and which didn't." },
  { name: "Resume studio", where: "Resume", href: "/resume", text: "Edit your resume and export a tailored PDF for any job." },
  { name: "Resume check", where: "Resume", href: "/analyzer", text: "See the skills real job posts ask for that your resume is missing." },
  { name: "Tracker", where: "Tracker", href: "/applications", text: "Move applications from saved to applied, interview and offer." },
  { name: "Career coach", where: "Coach", href: "/coach", text: "Practise interview questions based on your resume." },
  { name: "Job post reader", where: "Resume", href: "/parser", text: "Paste a job post and pull out what it actually requires." },
];

const toCityJob = (j: SalvoJob): CityJob => ({ url: j.url, company: j.company || "Company", title: j.title || "Role", score: jobScore(j) });

export default function Landing() {
  const [real, setReal] = useState<CityJob[] | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let live = true;
    salvoClient
      .getJobs({ mode: "global", limit: 100 })
      .then((d) => live && setReal(((d.jobs || []) as SalvoJob[]).filter((j) => !j.blocked).map(toCityJob)))
      .catch(() => live && setReal([]));
    return () => {
      live = false;
    };
  }, []);

  const demo = !real || real.length === 0;
  const jobs = demo ? DEMO_JOBS : real;
  const feed = useMemo(() => jobs.slice(0, 16), [jobs]);

  return (
    <div className="min-h-screen" style={{ background: "var(--page)", color: "var(--ink)" }}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>

      <header className="mx-auto max-w-[1180px] px-5 sm:px-7">
        <nav aria-label="Main" className="flex items-center justify-between py-4">
          <Link href="/" className="font-display text-[30px] font-black leading-none no-underline">
            Fletch
          </Link>
          <div className="hidden items-center gap-1 md:flex">
            {[
              ["Jobs", "/jobs"],
              ["Tracker", "/applications"],
              ["Resume", "/resume"],
              ["Coach", "/coach"],
            ].map(([name, href]) => (
              <Link key={href} href={href} className="px-3 py-3 font-medium no-underline transition-colors hover:text-[var(--ink)]" style={{ color: "var(--muted)" }}>
                {name}
              </Link>
            ))}
          </div>
          <Link href="/account" className="btn-ink min-h-[48px] no-underline">
            Sign in
          </Link>
        </nav>
      </header>

      <main id="main">
        {/* Hero: the city fills the right; copy, key and the tallest-towers list are plain HTML. */}
        <section className="relative md:min-h-[640px]" aria-labelledby="hero-title">
          <JobCity
            jobs={jobs}
            variant="hero"
            demo={demo}
            focusedUrl={focused}
            onHover={setFocused}
            className="h-[340px] md:absolute md:inset-0 md:h-auto"
          />
          <div className="pointer-events-none relative mx-auto max-w-[1180px] px-5 sm:px-7">
            <div className="pointer-events-auto max-w-[460px] pb-10 pt-6 md:pt-16">
              <h1 id="hero-title" className="m-0 mb-5 font-display text-[64px] font-black leading-[0.88] md:text-[92px]">
                Walk the city of jobs
              </h1>
              <p className="m-0 mb-7 max-w-[40ch] text-[18px] leading-relaxed" style={{ color: "var(--muted)" }}>
                Upload your resume and every open role we scan becomes a tower. The taller the tower, the better you fit. Click one to open the job.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/analyzer" className="btn-ink min-h-[48px] no-underline">
                  Upload resume
                </Link>
                <Link href="/jobs" className="min-h-[48px] px-2 py-3 font-semibold underline underline-offset-4">
                  See live jobs
                </Link>
              </div>
              <div className="mt-9" aria-labelledby="map-key">
                <p id="map-key" className="m-0 mb-1.5 text-[14px] font-semibold">
                  Map key
                </p>
                <ul className="m-0 grid w-max list-none grid-cols-2 gap-x-5 gap-y-1.5 p-0 text-[14px]" style={{ color: "var(--muted)" }}>
                  {KEY.map((k) => (
                    <li key={k.band} className="flex items-center gap-2">
                      <i aria-hidden className="inline-block h-3.5 w-3.5 rounded-[3px] border border-[#13263A33]" style={{ background: bandColor(k.band) }} />
                      {k.label}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
          <aside
            aria-labelledby="tallest"
            className="relative mx-5 mb-6 rounded-[14px] border p-4 md:absolute md:bottom-7 md:right-7 md:mx-0 md:mb-0 md:w-[300px]"
            style={{ background: "var(--panel)", borderColor: "var(--rule)" }}
          >
            {demo ? (
              <>
                <h2 id="tallest" className="m-0 mb-2 text-[22px] font-extrabold leading-none">
                  Build your city
                </h2>
                <p className="m-0 mb-3 text-[14px]" style={{ color: "var(--muted)" }}>
                  This is an example. Upload your resume and the towers become your real matches.
                </p>
                <Link href="/analyzer" className="btn-ink min-h-[44px] no-underline">
                  Upload resume
                </Link>
              </>
            ) : (
              <>
                <h2 id="tallest" className="m-0 mb-2 text-[22px] font-extrabold leading-none">
                  Tallest towers today
                </h2>
                <TallestList jobs={jobs} focusedUrl={focused} onFocusUrl={setFocused} />
              </>
            )}
          </aside>
        </section>

        {/* Just scanned: a moving strip for sighted users, a plain list for screen readers. */}
        <section aria-labelledby="just-scanned" className="flex items-center gap-3 border-y pl-5 sm:pl-7" style={{ borderColor: "var(--rule)", background: "#F3F7FA" }}>
          <h2 id="just-scanned" className="m-0 whitespace-nowrap font-sans text-[14px] font-semibold">
            Just scanned
          </h2>
          <ul className="sr-only">
            {feed.map((j) => (
              <li key={j.url}>
                {j.company}, {j.title}, score {Math.round(j.score)}
              </li>
            ))}
          </ul>
          <div
            aria-hidden
            className={`min-w-0 flex-1 [mask-image:linear-gradient(90deg,transparent,#000_40px,#000_calc(100%-40px),transparent)] ${paused ? "[&_.animate-marquee]:[animation-play-state:paused]" : ""}`}
          >
            <Marquee pauseOnHover repeat={2} className="py-3 [--duration:60s] [--gap:2.5rem]">
              {feed.map((j) => (
                <span key={j.url} className="flex items-center gap-2 whitespace-nowrap text-[14px]">
                  <span className="rounded px-1.5 py-1 font-display text-[15px] font-extrabold leading-none" style={bandBadgeStyle(bandFor(j.score))}>
                    {Math.round(j.score)}
                  </span>
                  <b className="font-semibold">{j.company}</b>
                  <span style={{ color: "var(--muted)" }}>{j.title}</span>
                </span>
              ))}
            </Marquee>
          </div>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            className="min-h-[44px] min-w-[44px] px-4 text-[14px] font-medium"
            style={{ color: "var(--muted)" }}
          >
            {paused ? "Play" : "Pause"}
          </button>
        </section>

        <div className="mx-auto max-w-[1180px] px-5 sm:px-7">
          <section aria-labelledby="how" className="py-24">
            <h2 id="how" className="m-0 mb-11 max-w-[14ch] text-[48px] font-black leading-[0.92] md:text-[64px]">
              From resume to a tailored application in three stops
            </h2>
            {/* The route: a transit line with three stops, because this really is a sequence. */}
            <ol className="relative m-0 grid list-none gap-7 p-0 md:grid-cols-3 md:pt-9">
              <span aria-hidden className="absolute left-2.5 right-[10%] top-2.5 hidden h-1.5 rounded-full md:block" style={{ background: "var(--ink)" }} />
              {STOPS.map((s) => (
                <li key={s.name} className="relative pl-10 md:pl-0">
                  <span aria-hidden className="absolute left-0 top-1 h-[26px] w-[26px] rounded-full border-[6px] bg-white md:-top-9" style={{ borderColor: "var(--ink)" }} />
                  <h3 className="m-0 mb-2 text-[28px] font-extrabold leading-none">{s.name}</h3>
                  <p className="m-0 max-w-[32ch]" style={{ color: "var(--muted)" }}>
                    {s.text}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="next" className="pb-24">
            <h2 id="next" className="m-0 mb-11 text-[48px] font-black leading-[0.92] md:text-[64px]">
              Where to go next
            </h2>
            <ul className="m-0 grid list-none border-t-2 p-0 md:grid-cols-2 md:gap-x-14" style={{ borderColor: "var(--ink)" }}>
              {DIRECTORY.map((d) => (
                <li key={d.href} className="border-b" style={{ borderColor: "var(--rule)" }}>
                  <Link href={d.href} className="group grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-1 py-5 no-underline">
                    <span className="font-display text-[30px] font-extrabold leading-none underline-offset-4 group-hover:underline">{d.name}</span>
                    <span className="self-end text-[14px]" style={{ color: "var(--muted)" }}>
                      {d.where}
                    </span>
                    <span className="col-span-2" style={{ color: "var(--muted)" }}>
                      {d.text}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="closing" className="grid items-end gap-6 rounded-[24px] p-9 text-white md:grid-cols-[1fr_auto] md:p-16" style={{ background: "var(--ink)" }}>
            <div>
              <h2 id="closing" className="m-0 max-w-[16ch] text-[44px] font-black leading-[0.92] text-white md:text-[56px]">
                Upload once, and your city keeps growing
              </h2>
              <p className="m-0 mt-3 max-w-[44ch]" style={{ color: "#C7D3DF" }}>
                Each new scan adds towers for the jobs you&apos;d fit, so the best ones are always easy to spot.
              </p>
            </div>
            <Link href="/analyzer" className="btn-ink min-h-[48px] no-underline" style={{ background: "#fff", color: "var(--ink)" }}>
              Upload resume
            </Link>
          </section>
        </div>
      </main>

      <footer className="mx-auto flex max-w-[1180px] gap-6 px-5 pb-14 pt-9 text-[14px] sm:px-7" style={{ color: "var(--muted)" }}>
        <span>Fletch</span>
        <a href="https://github.com/ArpitThakur7" className="underline-offset-4 hover:underline">
          GitHub
        </a>
        <Link href="/settings" className="underline-offset-4 hover:underline">
          Settings
        </Link>
      </footer>
    </div>
  );
}
