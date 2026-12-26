"use client";

import React from "react";
import { MapPin, Search, X } from "lucide-react";
import { JobSearchResult } from "@/lib/fletchClient";
import { bandColor, bandFor } from "@/lib/jobScore";

export type Level = "any" | "early" | "senior";
export type Market = "all" | "saved";
export type WorkMode = "any" | "remote" | "hybrid" | "onsite";
export type JobType = "any" | "fulltime" | "internship" | "contract" | "parttime";

// Option lists, also used for the active-filter chips above the job list.
export const levels: [Level, string][] = [["any", "Any"], ["early", "Early career"], ["senior", "Senior"]];
export const workModes: [WorkMode, string][] = [["any", "Any"], ["remote", "Remote"], ["hybrid", "Hybrid"], ["onsite", "On-site"]];
export const jobTypes: [JobType, string][] = [["any", "Any"], ["fulltime", "Full-time"], ["internship", "Internship"], ["contract", "Contract"], ["parttime", "Part-time"]];
export const postedWithins: [number, string][] = [[0, "Any time"], [1, "Past 24 hours"], [3, "Past 3 days"], [7, "Past week"], [14, "Past 2 weeks"]];

export interface Filters {
  query: string;
  location: string;
  minFit: number;
  sources: string[];
  level: Level;
  workMode: WorkMode;
  jobType: JobType;
  postedWithin: number;
  company: string;
  exclude: string;
  topic: string;
  showHidden: boolean;
}

export const defaultFilters: Filters = {
  query: "",
  location: "",
  minFit: 0,
  sources: [],
  level: "any",
  workMode: "any",
  jobType: "any",
  postedWithin: 0,
  company: "",
  exclude: "",
  topic: "",
  showHidden: false,
};

/** Topic ids match the engine's patterns in engine/lib/job-search.mjs. */
export const topics: { id: string; label: string }[] = [
  { id: "ai", label: "Python and AI" },
  { id: "frontend", label: "Frontend" },
  { id: "backend", label: "Backend and APIs" },
  { id: "data", label: "Data" },
  { id: "devops", label: "Cloud and DevOps" },
];

const PLACES = ["India", "United States", "United Kingdom", "Germany", "Canada", "Singapore"];

interface Props {
  facets: JobSearchResult["facets"];
  filters: Filters;
  onChange: (next: Partial<Filters>) => void;
  onReset: () => void;
  market: Market;
  onMarket: (m: Market) => void;
  savedCount: number;
  searchRef?: React.Ref<HTMLInputElement>;
}

const BUCKETS = 20;

export default function FilterRail({ facets, filters, onChange, onReset, market, onMarket, savedCount, searchRef }: Props) {
  const { histogram, sources, hiddenCount } = facets;
  const peak = Math.max(1, ...histogram);
  const marketTotal = histogram.reduce((a, b) => a + b, 0);
  // minFit moves in steps of 5, the same width as a histogram bucket.
  const atOrAbove = histogram.slice(Math.floor(filters.minFit / (100 / BUCKETS))).reduce((a, b) => a + b, 0);
  const dirty = JSON.stringify({ ...filters, showHidden: false }) !== JSON.stringify({ ...defaultFilters });

  const toggleSource = (s: string) =>
    onChange({ sources: filters.sources.includes(s) ? filters.sources.filter((x) => x !== s) : [...filters.sources, s] });

  return (
    <div className="space-y-6 text-[15px]">
      {/* Search */}
      <div className="relative">
        <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-50" aria-hidden />
        <input
          ref={searchRef}
          type="search"
          value={filters.query}
          onChange={(e) => onChange({ query: e.target.value })}
          placeholder="Title, company, skill…"
          aria-label="Search jobs"
          className="w-full pl-10 pr-9 py-3 rounded-2xl bg-white/70 dark:bg-white/5 border outline-none focus:ring-2"
          style={{ borderColor: "var(--rule)", ["--tw-ring-color" as string]: "var(--band-strong-text)" }}
        />
        <kbd className="hidden lg:block absolute right-3 top-1/2 -translate-y-1/2 text-[11px] px-1.5 rounded border opacity-50" style={{ borderColor: "var(--rule)" }}>/</kbd>
      </div>

      {/* Market */}
      <fieldset>
        <legend className="font-semibold mb-2">Show</legend>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]">
          {(
            [
              ["all", "All jobs"],
              ["saved", `Saved ${savedCount}`],
            ] as [Market, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => onMarket(id)}
              aria-pressed={market === id}
              className={`py-2 rounded-xl text-sm font-semibold transition-colors ${market === id ? "bg-white dark:bg-white/15 shadow-sm" : "opacity-70 hover:opacity-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>

      {/* Location */}
      <fieldset>
        <legend className="font-semibold mb-2">Location</legend>
        <div className="relative">
          <MapPin size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-50" aria-hidden />
          <input
            type="search"
            value={filters.location}
            onChange={(e) => onChange({ location: e.target.value })}
            placeholder="City or country"
            aria-label="Location"
            className="w-full pl-10 pr-3 py-2.5 rounded-2xl bg-white/70 border outline-none focus:ring-2"
            style={{ borderColor: "var(--rule)", ["--tw-ring-color" as string]: "var(--band-strong-text)" }}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {PLACES.map((p) => (
            <Chip key={p} active={filters.location === p} onClick={() => onChange({ location: filters.location === p ? "" : p })}>
              {p}
            </Chip>
          ))}
        </div>
      </fieldset>

      {/* Fit score with distribution */}
      <fieldset>
        <div className="flex items-baseline justify-between mb-2">
          <legend className="font-semibold">Minimum fit</legend>
          <span className="text-sm font-bold tabular">
            {filters.minFit}
          </span>
        </div>
        <div className="flex items-end gap-[2px] h-12 mb-2" aria-hidden>
          {histogram.map((c, i) => {
            const bucketStart = i * (100 / BUCKETS);
            const on = bucketStart + 100 / BUCKETS > filters.minFit;
            return (
              <span
                key={i}
                className="flex-1 rounded-t-[3px] transition-opacity"
                style={{ height: `${Math.max(4, (c / peak) * 100)}%`, background: bandColor(bandFor(bucketStart + 2)), opacity: on ? 1 : 0.25 }}
              />
            );
          })}
        </div>
        <input
          type="range"
          min={0}
          max={95}
          step={5}
          value={filters.minFit}
          onChange={(e) => onChange({ minFit: Number(e.target.value) })}
          className="fit-range"
          aria-label="Minimum fit score"
        />
        <p className="text-xs mt-2" style={{ color: "var(--muted)" }}>
          {atOrAbove} of {marketTotal} jobs score {filters.minFit} or higher
        </p>
      </fieldset>

      <ChipGroup legend="Date posted" options={postedWithins} value={filters.postedWithin} onPick={(postedWithin) => onChange({ postedWithin })} />
      <ChipGroup legend="Work mode" options={workModes} value={filters.workMode} onPick={(workMode) => onChange({ workMode })} />
      <ChipGroup legend="Job type" options={jobTypes} value={filters.jobType} onPick={(jobType) => onChange({ jobType })} />
      <ChipGroup legend="Level" options={levels} value={filters.level} onPick={(level) => onChange({ level })} />

      {/* Topics */}
      <fieldset>
        <legend className="font-semibold mb-2">Topic</legend>
        <div className="flex flex-wrap gap-2">
          {topics.map((t) => (
            <Chip key={t.id} active={filters.topic === t.id} onClick={() => onChange({ topic: filters.topic === t.id ? "" : t.id })}>
              {t.label}
            </Chip>
          ))}
        </div>
      </fieldset>

      <TextFilter label="Company" placeholder="e.g. Stripe" value={filters.company} onChange={(company) => onChange({ company })} />
      <TextFilter
        label="Hide titles with"
        placeholder="e.g. sales, manager"
        hint="Separate words with commas."
        value={filters.exclude}
        onChange={(exclude) => onChange({ exclude })}
      />

      {/* Sources */}
      {sources.length > 0 && (
        <fieldset>
          <legend className="font-semibold mb-2">Job board</legend>
          <ul className="space-y-1">
            {sources.map(([s, n]) => (
              <li key={s}>
                <label className="flex items-center gap-3 py-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={filters.sources.includes(s)}
                    onChange={() => toggleSource(s)}
                    className="w-4 h-4 rounded accent-[var(--band-strong-text)]"
                  />
                  <span className="flex-1 capitalize">{s.replace(/-/g, " ")}</span>
                  <span className="text-sm tabular" style={{ color: "var(--muted)" }}>{n}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <div className="flex items-center justify-between pt-1">
        {hiddenCount > 0 ? (
          <button onClick={() => onChange({ showHidden: !filters.showHidden })} className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
            {filters.showHidden ? "Hide dismissed jobs" : `Show ${hiddenCount} dismissed`}
          </button>
        ) : (
          <span />
        )}
        {dirty && (
          <button onClick={onReset} className="inline-flex items-center gap-1 text-sm font-semibold" style={{ color: "var(--band-strong-text)" }}>
            <X size={14} /> Clear filters
          </button>
        )}
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className="px-3.5 py-1.5 rounded-full text-sm font-medium border transition-colors"
      style={
        active
          ? { background: "var(--band-strong-text)", color: "#fff", borderColor: "var(--band-strong-text)" }
          : { borderColor: "var(--rule)", background: "rgba(255,255,255,0.35)" }
      }
    >
      {children}
    </button>
  );
}

function ChipGroup<T extends string | number>({ legend, options, value, onPick }: { legend: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="font-semibold mb-2">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, label]) => (
          <Chip key={String(id)} active={value === id} onClick={() => onPick(id)}>
            {label}
          </Chip>
        ))}
      </div>
    </fieldset>
  );
}

function TextFilter({ label, placeholder, hint, value, onChange }: { label: string; placeholder: string; hint?: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="font-semibold mb-2 block">{label}</span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-4 py-2.5 rounded-2xl bg-white/70 border outline-none focus:ring-2"
        style={{ borderColor: "var(--rule)", ["--tw-ring-color" as string]: "var(--band-strong-text)" }}
      />
      {hint && (
        <span className="text-xs mt-1.5 block" style={{ color: "var(--muted)" }}>
          {hint}
        </span>
      )}
    </label>
  );
}
