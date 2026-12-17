"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { useReducedMotion } from "motion/react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { salvoClient, SalvoJob } from "@/lib/salvoClient";
import { fitColor, fitLabel, jobScore } from "@/lib/jobScore";
import SmoothScroll from "@/components/fx/SmoothScroll";
import TopologyBackground from "@/components/fx/TopologyBackground";
import ScrollVelocity from "@/components/bits/ScrollVelocity/ScrollVelocity";
import CountUp from "@/components/bits/CountUp/CountUp";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const JobConstellation3D = dynamic(() => import("@/components/salvo/JobConstellation3D"), {
  ssr: false,
  loading: () => <TargetNote>Setting up the target…</TargetNote>,
});

function TargetNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 grid place-items-center p-10 text-center">
      <p className="font-display text-2xl italic max-w-[18rem]" style={{ color: "var(--ink-muted)" }}>{children}</p>
    </div>
  );
}

const steps = [
  { title: "Scan the boards", body: "Salvo pulls new openings from Greenhouse, Lever, Ashby, RemoteOK and a few more.", href: "/jobs?scan=1", cta: "Run a scan" },
  { title: "Score each one", body: "Your rules and the prediction model give every posting a fit score out of 100.", href: "/jobs", cta: "See the scores" },
  { title: "Tailor the resume", body: "Rewrite your resume for one job. It only rewords what you already have.", href: "/resume", cta: "Open the studio" },
  { title: "Apply and track", body: "Mark what you sent and follow each application through to an answer.", href: "/applications", cta: "Open the tracker" },
];

const tools = [
  { title: "Resume check", body: "See which skills real postings ask for that your resume leaves out.", href: "/analyzer" },
  { title: "Job post reader", body: "Paste a posting and get its requirements back as a checklist.", href: "/parser" },
  { title: "Career coach", body: "Practise interview answers and get notes on your resume.", href: "/coach" },
];

const boards = "Greenhouse · Lever · Ashby · RemoteOK · Workable · ";

function timeAgo(iso: string | null) {
  if (!iso) return null;
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs} h ago`;
  return `${Math.round(hrs / 24)} days ago`;
}

export default function Dashboard() {
  const router = useRouter();
  const { currentThemeColors } = useApp();
  const reduce = useReducedMotion();
  const root = useRef<HTMLDivElement>(null);
  const [jobs, setJobs] = useState<SalvoJob[]>([]);
  const [scannedAt, setScannedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [marqueePaused, setMarqueePaused] = useState(false);

  useEffect(() => {
    let live = true;
    salvoClient
      .getJobs({ mode: "global", limit: 100 })
      .then((data) => {
        if (!live) return;
        setJobs((data.jobs || []).filter((j: SalvoJob) => !j.blocked));
        setScannedAt(data.scannedAt || null);
      })
      .catch(() => {})
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, []);

  const ranked = useMemo(() => [...jobs].sort((a, b) => jobScore(b) - jobScore(a)), [jobs]);
  const strong = ranked.filter((j) => jobScore(j) >= 75).length;
  const openJob = (j: SalvoJob) => router.push(`/jobs?focus=${encodeURIComponent(j.url)}`);
  const ink = currentThemeColors.textColor || "#191713";
  const paper = currentThemeColors.bgDark;

  // Hero entrance and the scroll-drawn arrow: once per visit, only when motion is allowed.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.to(".hero-line > span", { y: 0, duration: 1.1, ease: "expo.out", stagger: 0.09, delay: 0.1 });
        gsap.to(".hero [data-reveal]", { opacity: 1, duration: 0.8, ease: "power2.out", stagger: 0.07, delay: 0.45 });
        gsap.fromTo(
          ".flight-path",
          { strokeDashoffset: 1 },
          { strokeDashoffset: 0, ease: "none", scrollTrigger: { trigger: ".steps", start: "top 75%", end: "bottom 60%", scrub: 0.6 } }
        );
        ScrollTrigger.batch(".section [data-reveal]", {
          start: "top 88%",
          once: true,
          onEnter: (els) => gsap.fromTo(els, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.06 }),
        });
      });
      mm.add("(prefers-reduced-motion: reduce)", () => {
        gsap.set("[data-reveal]", { opacity: 1 });
      });
    },
    { scope: root }
  );

  // The match list changes height once jobs arrive; triggers below it must re-measure.
  useEffect(() => {
    if (!loading) ScrollTrigger.refresh();
  }, [loading, ranked.length]);

  return (
    <div ref={root} className="max-w-[1280px] mx-auto pb-16">
      <SmoothScroll />

      {/* ── Hero ───────────────────────────────────────────── */}
      <section className="hero relative overflow-hidden border rounded-[6px] grid xl:grid-cols-[1.05fr_1fr] min-h-[600px]" style={{ borderColor: "var(--line)" }}>
        <TopologyBackground ink={ink} paper={paper} className="absolute inset-0 opacity-[0.22] pointer-events-none" />

        <div className="relative p-7 sm:p-10 lg:p-14 flex flex-col justify-between gap-10">
          <p data-reveal className="font-mono-label flex items-center gap-3" style={{ color: "var(--ink-muted)" }}>
            <span className="w-6 h-px" style={{ background: "var(--signal)" }} />
            Fletch · job feed
          </p>

          <div className="space-y-7">
            <h1 className="font-display font-normal text-[46px] sm:text-[64px] lg:text-[80px] leading-[0.96] tracking-[-0.035em]">
              <span className="hero-line"><span>Every job,</span></span>
              <span className="hero-line"><span>scored against</span></span>
              <span className="hero-line"><span><em className="italic" style={{ color: "var(--signal)" }}>your</em> resume.</span></span>
            </h1>
            <p data-reveal className="text-lg leading-relaxed max-w-[32rem]" style={{ color: "var(--ink-muted)" }}>
              Fletch reads the job boards for you, scores every opening against your resume, and helps you rewrite it for the few worth sending.
            </p>
            <div data-reveal className="flex flex-wrap items-center gap-5">
              <Link href="/jobs" className="btn-ink">
                Open the job feed <ArrowRight size={17} />
              </Link>
              <Link href="/jobs?scan=1" className="link-underline font-semibold pb-0.5">
                Scan the boards now
              </Link>
            </div>
          </div>

          <dl data-reveal className="grid grid-cols-3 gap-6 border-t pt-5 max-w-[30rem]" style={{ borderColor: "var(--line)" }}>
            <Stat label="Jobs scored" loading={loading}>
              <CountUp to={jobs.length} duration={1.4} />
            </Stat>
            <Stat label="Strong fits" loading={loading}>
              <span style={{ color: "var(--fit-high)" }}>
                <CountUp to={strong} duration={1.4} />
              </span>
            </Stat>
            <Stat label="Last scan" loading={loading}>
              <span className="text-[22px]">{timeAgo(scannedAt) || "—"}</span>
            </Stat>
          </dl>
        </div>

        <div className="relative min-h-[420px] border-t xl:border-t-0 xl:border-l" style={{ borderColor: "var(--line)" }}>
          {jobs.length > 0 ? (
            <JobConstellation3D jobs={ranked.slice(0, 48)} primary={currentThemeColors.primary} ink={ink} onPick={openJob} />
          ) : (
            <TargetNote>{loading ? "Setting up the target…" : "No jobs on the board yet. Run a scan to fill it."}</TargetNote>
          )}
          {!loading && jobs.length > 0 && (
            <div className="absolute left-5 right-5 bottom-4 flex flex-wrap items-center gap-x-5 gap-y-1 pointer-events-none font-mono-label" style={{ color: "var(--ink-muted)" }}>
              {[80, 60, 40].map((s) => (
                <span key={s} className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ background: fitColor(s) }} />
                  {fitLabel(s)}
                </span>
              ))}
              <span className="ml-auto normal-case tracking-normal text-xs">Closer to the centre, better fit. Click a pin to open it.</span>
            </div>
          )}
        </div>
      </section>

      {/* ── Boards marquee ─────────────────────────────────── */}
      <div className="relative my-14 border-y py-5 overflow-hidden" style={{ borderColor: "var(--line)" }} aria-label="Boards Fletch scans">
        {!reduce && (
          // WCAG 2.2.2: anything that moves on its own for more than 5s needs a way to stop it.
          <button
            onClick={() => setMarqueePaused((p) => !p)}
            aria-pressed={marqueePaused}
            className="absolute right-2 top-1/2 -translate-y-1/2 z-10 font-mono-label px-2.5 py-1.5 rounded-[4px] border"
            style={{ borderColor: "var(--line)", background: "var(--paper)" }}
          >
            {marqueePaused ? "Play" : "Pause"}
          </button>
        )}
        {reduce || marqueePaused ? (
          <p className="font-display italic text-4xl sm:text-6xl font-light tracking-[-0.02em] px-2 whitespace-nowrap">{boards}</p>
        ) : (
          <ScrollVelocity
            texts={[boards]}
            velocity={40}
            numCopies={4}
            pauseOnHover
            className="font-display italic text-4xl sm:text-6xl font-light tracking-[-0.02em] px-2"
            parallaxClassName="relative overflow-hidden"
            scrollerClassName="flex whitespace-nowrap"
          />
        )}
      </div>

      {/* ── How it works ───────────────────────────────────── */}
      <section className="section space-y-10">
        <SectionHead index="01" title="How Fletch works" />
        <div className="steps relative">
          <svg className="hidden lg:block absolute -top-3 left-0 w-full h-6 overflow-visible" viewBox="0 0 1000 24" preserveAspectRatio="none" aria-hidden>
            <path className="flight-path" d="M2 12 H990" pathLength={1} strokeDasharray="1" stroke="var(--signal)" strokeWidth="1.5" fill="none" />
          </svg>
          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 border-t lg:border-t-0" style={{ borderColor: "var(--line)" }}>
            {steps.map((s, i) => (
              <li
                key={s.title}
                data-reveal
                className="flex flex-col gap-4 py-8 lg:pt-12 sm:pr-8 lg:pl-6 first:lg:pl-0 border-b lg:border-b-0 lg:border-l first:lg:border-l-0"
                style={{ borderColor: "var(--line)" }}
              >
                <span className="font-display text-6xl font-light italic tabular" style={{ color: "var(--signal)" }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="font-display text-2xl font-medium">{s.title}</h3>
                <p className="text-[15px] leading-relaxed flex-1" style={{ color: "var(--ink-muted)" }}>{s.body}</p>
                <Link href={s.href} className="link-underline self-start text-sm font-semibold pb-0.5">
                  {s.cta}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Best matches ───────────────────────────────────── */}
      <section className="section mt-24 space-y-8">
        <SectionHead
          index="02"
          title="Your best matches right now"
          aside={
            <Link href="/jobs" className="link-underline text-sm font-semibold pb-0.5 shrink-0">
              {jobs.length === 1 ? "The 1 job" : `All ${jobs.length || ""} jobs`}
            </Link>
          }
        />
        <ol className="border-t" style={{ borderColor: "var(--line)" }}>
          {loading
            ? Array.from({ length: 6 }).map((_, i) => (
                // Same count and height as the real rows (two-line title on phones), so nothing below jumps.
                <li key={i} className="h-[106px] sm:h-[84px] border-b animate-pulse" style={{ borderColor: "var(--line)", background: "color-mix(in srgb, var(--ink) 3%, transparent)" }} />
              ))
            : ranked.slice(0, 6).map((j, i) => {
                const s = jobScore(j);
                return (
                  <li key={j.url} className="match-row border-b" style={{ borderColor: "var(--line)" }}>
                    <button onClick={() => openJob(j)} className="w-full grid grid-cols-[2.2rem_4.5rem_1fr_auto] sm:grid-cols-[3rem_6rem_1fr_14rem_auto] items-center gap-3 sm:gap-6 py-5 px-1 sm:px-3 text-left">
                      <span className="font-mono-label tabular" style={{ color: "var(--ink-muted)" }}>{String(i + 1).padStart(2, "0")}</span>
                      <span className="font-display text-4xl sm:text-5xl font-light tabular leading-none" style={{ color: fitColor(s) }}>
                        {s}
                      </span>
                      <span className="min-w-0">
                        <span className="font-semibold text-[17px] leading-snug line-clamp-2" title={j.title}>{j.title}</span>
                        <span className="block text-sm mt-0.5 truncate" style={{ color: "var(--ink-muted)" }} title={j.company}>{j.company}</span>
                      </span>
                      <span className="hidden sm:block text-sm truncate" style={{ color: "var(--ink-muted)" }}>{j.location || "Location not listed"}</span>
                      <ArrowUpRight size={20} className="match-arrow" aria-hidden />
                    </button>
                  </li>
                );
              })}
        </ol>
        {!loading && jobs.length === 0 && (
          <div className="py-10 space-y-3">
            <p className="font-display text-2xl">Nothing to rank yet.</p>
            <p className="text-sm" style={{ color: "var(--ink-muted)" }}>Start the Salvo engine and run a scan to pull jobs in.</p>
            <Link href="/jobs?scan=1" className="btn-line mt-2">Run a scan</Link>
          </div>
        )}
      </section>

      {/* ── Tools ──────────────────────────────────────────── */}
      <section className="section mt-24 space-y-8">
        <SectionHead index="03" title="Work on your resume" />
        <div className="grid md:grid-cols-3 border-t" style={{ borderColor: "var(--line)" }}>
          {tools.map((t) => (
            <Link
              key={t.href}
              href={t.href}
              data-reveal
              className="match-row group flex flex-col gap-3 py-7 md:px-6 first:md:pl-0 border-b md:border-b-0 md:border-l first:md:border-l-0"
              style={{ borderColor: "var(--line)" }}
            >
              <span className="flex items-center justify-between font-display text-2xl font-medium">
                {t.title}
                <ArrowUpRight size={20} className="match-arrow" aria-hidden />
              </span>
              <span className="text-[15px] leading-relaxed" style={{ color: "var(--ink-muted)" }}>{t.body}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

function SectionHead({ index, title, aside }: { index: string; title: string; aside?: React.ReactNode }) {
  return (
    <div data-reveal className="flex items-end justify-between gap-6">
      <div className="flex items-baseline gap-5">
        <span className="font-mono-label tabular" style={{ color: "var(--signal)" }}>{index}</span>
        <h2 className="font-display text-4xl sm:text-5xl font-normal tracking-[-0.03em]">{title}</h2>
      </div>
      {aside}
    </div>
  );
}

function Stat({ label, loading, children }: { label: string; loading: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="font-mono-label" style={{ color: "var(--ink-muted)" }}>{label}</dt>
      <dd className="font-display text-[34px] font-light leading-none tabular">{loading ? "—" : children}</dd>
    </div>
  );
}
