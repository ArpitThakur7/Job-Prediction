"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, SlidersHorizontal, X } from "lucide-react";
import { fletchClient, FletchJob, FletchApiError, JobSearchResult } from "@/lib/fletchClient";
import { jobScore } from "@/lib/jobScore";
import JobRowList from "@/components/fletch/JobRowList";
import JobPreviewDrawer from "@/components/fletch/JobPreviewDrawer";
import ScanModal from "@/components/fletch/ScanModal";
import TailorModal from "@/components/fletch/TailorModal";
import ApplyModal from "@/components/fletch/ApplyModal";
import AutoApplyModal from "@/components/fletch/AutoApplyModal";
import FletchConnectionGuard from "@/components/fletch/FletchConnectionGuard";
import FilterRail, { defaultFilters, Filters, jobTypes, levels, Market, postedWithins, topics, workModes } from "@/components/fletch/FilterRail";
import { useToast } from "@/context/ToastContext";
import { playPixelFx } from "@/components/fx/pixelFx";

type SortBy = "fit" | "newest" | "company";

const SAVED_KEY = "fletch_saved_job_urls";
const HIDDEN_KEY = "fletch_dismissed_job_urls";
const CELEBRATED_KEY = "fletch_strong_seen_urls";
const PAGE_SIZE = 18;

function loadSet(key: string) {
  try {
    // Fallback to the key from before the rename, so saved and hidden jobs carry over.
    const raw = localStorage.getItem(key) ?? localStorage.getItem(key.replace(/^fletch_/, "salvo_"));
    return new Set<string>(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set<string>();
  }
}

function storeSet(key: string, set: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {}
}

export default function JobsPage() {
  const { addToast } = useToast();
  const searchRef = useRef<HTMLInputElement>(null);

  const [jobs, setJobs] = useState<FletchJob[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<JobSearchResult["facets"]>({ sources: [], histogram: new Array(20).fill(0), hiddenCount: 0 });
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [scannedAt, setScannedAt] = useState<string | null>(null);

  const [market, setMarket] = useState<Market>("all");
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [sortBy, setSortBy] = useState<SortBy>("fit");
  const [page, setPage] = useState(1);
  const [sheetOpen, setSheetOpen] = useState(false);

  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const [previewJob, setPreviewJob] = useState<FletchJob | null>(null);
  const [tailorJob, setTailorJob] = useState<FletchJob | null>(null);
  const [applyJob, setApplyJob] = useState<FletchJob | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [autoApplyOpen, setAutoApplyOpen] = useState(false);
  const focusUrl = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Browser-only state (localStorage, URL) is read after hydration so the static HTML matches.
  // Links from the home page: ?focus=<job url> opens a job, ?scan=1 opens the scanner.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setSaved(loadSet(SAVED_KEY));
    setHidden(loadSet(HIDDEN_KEY));
    const params = new URLSearchParams(window.location.search);
    if (params.get("scan") === "1") setScanOpen(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    focusUrl.current = params.get("focus");
  }, []);


  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The engine filters and pages the feed: a full scan holds 10k+ jobs, too many for the browser.
  // Saved and dismissed jobs live in this browser, so their urls travel with the request.
  const savedKey = market === "saved" ? [...saved].join("\n") : "";
  const hiddenKey = [...hidden].join("\n");
  useEffect(() => {
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const data = await fletchClient.searchJobs({
          ...filters,
          sort: sortBy,
          page,
          limit: PAGE_SIZE,
          only: market === "saved" ? (savedKey ? savedKey.split("\n") : []) : undefined,
          hidden: hiddenKey ? hiddenKey.split("\n") : [],
        });
        if (stale) return;
        setJobs(data.jobs || []);
        setTotal(data.total || 0);
        setFacets(data.facets);
        setScannedAt(data.scannedAt || null);
      } catch (err) {
        if (!stale && !(err instanceof FletchApiError && err.isOffline)) {
          addToast({ type: "error", title: "Couldn't load jobs", message: err instanceof Error ? err.message : String(err) });
        }
      } finally {
        if (!stale) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }, 200); // debounce typing and slider drags
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [filters, sortBy, page, market, savedKey, hiddenKey, reloadKey, addToast]);

  const fetchJobs = (manual = false) => {
    if (manual) setRefreshing(true);
    setReloadKey((n) => n + 1);
  };

  // ?focus=<job url> from the home page opens that job.
  useEffect(() => {
    const url = focusUrl.current;
    if (!url) return;
    focusUrl.current = null;
    fletchClient.getJob(url).then((d) => d?.job && setPreviewJob(d.job)).catch(() => {});
  }, []);

  const updateFilters = (next: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...next }));
    setPage(1);
  };
  const resetFilters = () => {
    setFilters(defaultFilters);
    setPage(1);
  };

  const toggleSave = useCallback(
    (job: FletchJob) => {
      setSaved((prev) => {
        const next = new Set(prev);
        if (next.has(job.url)) {
          next.delete(job.url);
          addToast({ type: "info", title: "Removed from saved", message: job.title });
        } else {
          next.add(job.url);
          addToast({ type: "success", title: "Saved", message: `${job.title} at ${job.company}` });
        }
        storeSet(SAVED_KEY, next);
        return next;
      });
    },
    [addToast]
  );

  const toggleHidden = useCallback(
    (job: FletchJob) => {
      setHidden((prev) => {
        const next = new Set(prev);
        if (next.has(job.url)) {
          next.delete(job.url);
        } else {
          next.add(job.url);
          addToast({ type: "info", title: "Hidden from your feed", message: job.title });
        }
        storeSet(HIDDEN_KEY, next);
        return next;
      });
    },
    [addToast]
  );

  const openApply = (job: FletchJob) => setApplyJob(job);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageJobs = jobs;
  const basicScores = jobs.some((j) => j.scoreSource === "basic");

  // A small reward the first time a job scores 75 or more: one burst on its row, never again for that job.
  useEffect(() => {
    if (loading) return;
    const seen = loadSet(CELEBRATED_KEY);
    const fresh = pageJobs.filter((j) => jobScore(j) >= 75 && !seen.has(j.url));
    if (!fresh.length) return;
    fresh.forEach((j) => seen.add(j.url));
    storeSet(CELEBRATED_KEY, seen);
    const row = listRef.current?.querySelector(`[data-url="${CSS.escape(fresh[0].url)}"]`);
    requestAnimationFrame(() => playPixelFx("strong", row ?? null, false));
  }, [loading, pageJobs]);

  const chips: { label: string; clear: () => void }[] = [];
  if (filters.query) chips.push({ label: `“${filters.query}”`, clear: () => updateFilters({ query: "" }) });
  if (filters.location) chips.push({ label: `In ${filters.location}`, clear: () => updateFilters({ location: "" }) });
  if (filters.minFit) chips.push({ label: `Score ${filters.minFit} or more`, clear: () => updateFilters({ minFit: 0 }) });
  const label = <T,>(options: [T, string][], v: T) => options.find(([id]) => id === v)?.[1] ?? "";
  if (filters.postedWithin) chips.push({ label: label(postedWithins, filters.postedWithin), clear: () => updateFilters({ postedWithin: 0 }) });
  if (filters.workMode !== "any") chips.push({ label: label(workModes, filters.workMode), clear: () => updateFilters({ workMode: "any" }) });
  if (filters.jobType !== "any") chips.push({ label: label(jobTypes, filters.jobType), clear: () => updateFilters({ jobType: "any" }) });
  if (filters.level !== "any") chips.push({ label: label(levels, filters.level), clear: () => updateFilters({ level: "any" }) });
  if (filters.company) chips.push({ label: `At ${filters.company}`, clear: () => updateFilters({ company: "" }) });
  if (filters.exclude) chips.push({ label: `Hiding “${filters.exclude}”`, clear: () => updateFilters({ exclude: "" }) });
  if (filters.topic) chips.push({ label: topics.find((t) => t.id === filters.topic)!.label, clear: () => updateFilters({ topic: "" }) });
  filters.sources.forEach((s) => chips.push({ label: s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " "), clear: () => updateFilters({ sources: filters.sources.filter((x) => x !== s) }) }));

  const rail = (
    <FilterRail
      facets={facets}
      filters={filters}
      onChange={updateFilters}
      onReset={resetFilters}
      market={market}
      onMarket={(m) => {
        setMarket(m);
        setPage(1);
      }}
      savedCount={saved.size}
      searchRef={searchRef}
    />
  );

  return (
    <FletchConnectionGuard>
      <div className="max-w-[1400px] mx-auto grid lg:grid-cols-[300px_minmax(0,1fr)] gap-6 items-start">
        <aside className="hidden rounded-[20px] border bg-white p-5 lg:block sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto" aria-label="Filters">
          {rail}
        </aside>

        <section className="space-y-5 min-w-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="mr-auto">
              <p className="m-0 font-display text-[32px] font-extrabold leading-none tabular">
                {loading ? "Loading jobs" : `${total.toLocaleString()} ${total === 1 ? "job" : "jobs"}`}
              </p>
              <p className="m-0 mt-1 text-[14px]" style={{ color: "var(--muted)" }}>
                {market === "saved" ? "Your saved jobs" : "Every job from the last scan"}
                {scannedAt && `, last scan ${new Date(scannedAt).toLocaleDateString()}`}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="btn-line min-h-[44px] lg:hidden"
            >
              <SlidersHorizontal size={16} aria-hidden /> Filters{chips.length ? ` (${chips.length})` : ""}
            </button>

            <label className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border bg-white pl-4 pr-2 text-[15px]" style={{ borderColor: "var(--rule)" }}>
              <span style={{ color: "var(--muted)" }}>Sort</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)} className="bg-transparent py-1 font-semibold outline-none">
                <option value="fit">Best fit</option>
                <option value="newest">Newest</option>
                <option value="company">Company A to Z</option>
              </select>
            </label>

            <button
              type="button"
              onClick={() => fetchJobs(true)}
              disabled={refreshing}
              className="icon-btn !h-11 !w-11 border bg-white disabled:opacity-50"
              style={{ borderColor: "var(--rule)" }}
              aria-label="Refresh the feed"
            >
              <RefreshCw size={18} className={refreshing ? "animate-spin" : ""} aria-hidden />
            </button>

            <button type="button" onClick={() => setAutoApplyOpen(true)} className="btn-line min-h-[44px]">
              Auto-apply
            </button>

            <button type="button" onClick={() => setScanOpen(true)} className="btn-ink min-h-[44px]">
              Scan job boards
            </button>
          </div>

          {basicScores && (
            <p className="m-0 rounded-xl border px-4 py-3 text-[15px]" style={{ borderColor: "var(--rule)", background: "var(--panel)", color: "var(--muted)" }}>
              Some scores are basic scores because the scoring service was offline. They update on their own once it&apos;s back.
            </p>
          )}

          {chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {chips.map((c) => (
                <button
                  key={c.label}
                  onClick={c.clear}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border bg-white py-1 pl-3 pr-2 text-[14px] font-medium"
                  style={{ borderColor: "var(--rule)" }}
                  aria-label={`Remove filter ${c.label}`}
                >
                  {c.label} <X size={14} />
                </button>
              ))}
              <button onClick={resetFilters} className="min-h-[36px] px-2 text-[14px] font-semibold underline underline-offset-4">
                Clear all
              </button>
            </div>
          )}

          {loading ? (
            <div className="overflow-hidden rounded-[20px] border bg-white" style={{ borderColor: "var(--rule)" }} aria-hidden>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-[76px] animate-pulse border-b" style={{ borderColor: "var(--rule)", background: i % 2 ? "#F3F7FA" : "#fff" }} />
              ))}
            </div>
          ) : pageJobs.length > 0 ? (
            <>
              <div ref={listRef} className="overflow-hidden rounded-[20px] border bg-white" style={{ borderColor: "var(--rule)" }}>
                <JobRowList
                  jobs={pageJobs}
                  onSelectJob={setPreviewJob}
                  onTailorClick={setTailorJob}
                  onApplyClick={openApply}
                  onToggleSave={toggleSave}
                  savedUrls={saved}
                />
              </div>

              {totalPages > 1 && (
                <nav className="flex items-center justify-center gap-3 pt-4" aria-label="Pages">
                  <button
                    disabled={page <= 1}
                    onClick={() => {
                      setPage((p) => p - 1);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="btn-line min-h-[44px] disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-[14px] tabular" style={{ color: "var(--muted)" }}>
                    Page {page} of {totalPages}
                  </span>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => {
                      setPage((p) => p + 1);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="btn-line min-h-[44px] disabled:opacity-40"
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          ) : (
            <div className="space-y-3 rounded-[20px] border bg-white p-10 text-center" style={{ borderColor: "var(--rule)" }}>
              <p className="m-0 font-display text-[28px] font-extrabold">
                {market === "saved" && saved.size === 0 ? "You haven't saved any jobs yet" : "No jobs match these filters"}
              </p>
              <p className="mx-auto max-w-md" style={{ color: "var(--muted)" }}>
                {market === "saved" && saved.size === 0
                  ? "Use the star on any job to keep it here."
                  : chips.length
                  ? "Lower the minimum fit or remove a filter to see more."
                  : "Run a scan to pull new jobs from the boards."}
              </p>
              <div className="flex justify-center gap-3 pt-2">
                {chips.length > 0 && (
                  <button onClick={resetFilters} className="btn-line min-h-[44px]">
                    Clear filters
                  </button>
                )}
                <button
                  onClick={() => (market === "saved" ? setMarket("all") : setScanOpen(true))}
                  className="btn-ink min-h-[44px]"
                >
                  {market === "saved" ? "Browse all jobs" : "Scan job boards"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Mobile filter sheet */}
      {sheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end bg-[#13263A]/40 lg:hidden" onClick={() => setSheetOpen(false)}>
          <div
            className="max-h-[85vh] overflow-y-auto rounded-t-[20px] bg-white p-5"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Filters"
          >
            <div className="flex items-center justify-between mb-4">
              <span className="font-display text-[26px] font-extrabold">Filters</span>
              <button onClick={() => setSheetOpen(false)} className="p-2 rounded-full hover:bg-black/5" aria-label="Close filters">
                <X size={18} />
              </button>
            </div>
            {rail}
            <button
              onClick={() => setSheetOpen(false)}
              className="btn-ink mt-6 min-h-[48px] w-full justify-center"
            >
              Show {total.toLocaleString()} jobs
            </button>
          </div>
        </div>
      )}

      <JobPreviewDrawer
        job={previewJob}
        isOpen={!!previewJob}
        onClose={() => setPreviewJob(null)}
        onTailorClick={setTailorJob}
        onApplyClick={openApply}
        onToggleSave={toggleSave}
        isSaved={previewJob ? saved.has(previewJob.url) : false}
      />
      <ScanModal
        isOpen={scanOpen}
        onClose={() => setScanOpen(false)}
        onScanComplete={() => {
          setScanOpen(false);
          fetchJobs(true);
        }}
      />
      <AutoApplyModal isOpen={autoApplyOpen} onClose={() => setAutoApplyOpen(false)} />
      <TailorModal job={tailorJob} isOpen={!!tailorJob} onClose={() => setTailorJob(null)} />
      <ApplyModal
        job={applyJob}
        isOpen={!!applyJob}
        onClose={() => setApplyJob(null)}
      />
    </FletchConnectionGuard>
  );
}
