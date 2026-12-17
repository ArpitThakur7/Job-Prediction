"use client";

import Link from "next/link";
import { bandFor, bandTextColor } from "@/lib/jobScore";
import { jobDetailHref, type CityJob } from "./cityLayout";

/** The city's tallest towers as real links: the keyboard and screen-reader way into the 3D view. */
export default function TallestList({
  jobs,
  limit = 5,
  focusedUrl,
  onFocusUrl,
  demo = false,
}: {
  jobs: CityJob[];
  limit?: number;
  focusedUrl: string | null;
  onFocusUrl: (url: string | null) => void;
  demo?: boolean;
}) {
  const top = [...jobs].sort((a, b) => b.score - a.score).slice(0, limit);
  return (
    <ol className="m-0 list-none p-0">
      {top.map((j) => {
        const on = j.url === focusedUrl;
        const label = `${j.company}, ${j.title}, score ${Math.round(j.score)}`;
        return (
          <li key={j.url}>
            <Link
              href={demo ? "/analyzer" : jobDetailHref(j.url)}
              aria-label={demo ? `${label} (example)` : label}
              title={`${j.company}: ${j.title}`}
              onFocus={() => onFocusUrl(j.url)}
              onBlur={() => onFocusUrl(null)}
              onMouseEnter={() => onFocusUrl(j.url)}
              onMouseLeave={() => onFocusUrl(null)}
              className="-mx-1.5 grid min-h-[44px] grid-cols-[1fr_auto] gap-x-3 rounded-lg px-1.5 py-2 no-underline transition-colors"
              style={{ background: on ? "var(--page)" : "transparent" }}
            >
              <span className="truncate font-semibold">{j.company}</span>
              <span
                className="row-span-2 self-center font-display text-[26px] font-extrabold leading-none tabular"
                style={{ color: bandTextColor(bandFor(j.score)) }}
              >
                {Math.round(j.score)}
              </span>
              <span className="truncate text-[13px]" style={{ color: "var(--muted)" }}>
                {j.title}
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
