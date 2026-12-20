"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Download, FileText, RefreshCw } from "lucide-react";
import { salvoClient, JobHuntStatus } from "@/lib/salvoClient";
import SalvoConnectionGuard from "@/components/salvo/SalvoConnectionGuard";
import FormattedMarkdown from "@/components/FormattedMarkdown";
import { useApp } from "@/context/AppContext";

// Same order as the tracker's Status dropdown (engine/lib/job-hunt.mjs STATUSES).
const STATUSES = ["Shortlisted", "Applied", "Viewed", "Interview", "Rejected", "Offer", "Withdrawn", "Failed"];

const muted = { color: "var(--ink-muted)" };
const line = { borderColor: "var(--line)" };

export default function JobHuntPage() {
  const { theme } = useApp();
  const [data, setData] = useState<JobHuntStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(
    () =>
      salvoClient
        .getJobHunt()
        .then((d) => { setData(d); setError(null); })
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false)),
    [],
  );
  useEffect(() => { fetchData(); }, [fetchData]);
  const load = () => { setLoading(true); fetchData(); };

  const rows = data?.rows ?? [];
  const shortlisted = rows.filter((r) => r.Status === "Shortlisted");
  const s = data?.summary;
  const setup: [string, boolean][] = data?.initialized
    ? [
        ["Job Hunt folder", true],
        ["CV approved and built", Boolean(data.cv?.pdfs.length)],
        ["Preferences saved", Boolean(data.profileSaved)],
        ["Tracker created", true],
        ["First shortlist", rows.length > 0],
      ]
    : [];

  return (
    <SalvoConnectionGuard>
      <div className="max-w-[1400px] mx-auto space-y-10 pb-10">
        <header className="flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[260px]">
            {/* The shell header already shows "Job Hunt"; the h1 is for screen readers. */}
            <h1 className="sr-only">Job Hunt</h1>
            <p className="text-sm max-w-2xl" style={muted}>
              Claude runs this section: type <code className="font-mono">/job-hunt</code> in a Claude session in this project. It searches LinkedIn, Naukri,
              Instahyre, Hirist, Foundit and Indeed, shortlists jobs here, and applies only to the ones you approve.
            </p>
          </div>
          <button onClick={load} className="btn-line !py-2 !px-3 text-sm" disabled={loading}>
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden /> Refresh
          </button>
          {data?.initialized && (
            <a href={salvoClient.getJobHuntFileUrl("tracker")} className="btn-ink !py-2 !px-3 text-sm">
              <Download size={14} aria-hidden /> Tracker (.xlsx)
            </a>
          )}
          {data?.cv?.pdfs.map((pdf) => (
            <a key={pdf} href={salvoClient.getJobHuntFileUrl("cv", pdf)} target="_blank" rel="noreferrer" className="btn-line !py-2 !px-3 text-sm">
              <FileText size={14} aria-hidden /> {pdf.replace(/\.pdf$/, "").replace(/_/g, " ")}
            </a>
          ))}
        </header>

        {error && <p role="alert" className="text-sm" style={{ color: "var(--fit-low)" }}>{error}</p>}

        {!loading && data && !data.initialized && (
          <section className="border rounded-[6px] p-6 space-y-2" style={line}>
            <h2 className="font-semibold">Not set up yet</h2>
            <p className="text-sm" style={muted}>
              Open a Claude session in this project and type <code className="font-mono">/job-hunt</code>. It creates the Job Hunt folder at{" "}
              <code className="font-mono break-all">{data.dir}</code>, builds your CV and asks for your preferences before any search.
            </p>
          </section>
        )}

        {data?.initialized && s && (
          <>
            <section aria-label="Setup" className="grid gap-2 sm:grid-cols-5">
              {setup.map(([label, done]) => (
                <div key={label} className="border rounded-[6px] px-4 py-3 text-sm flex items-center gap-2" style={line}>
                  <span aria-hidden style={{ color: done ? "var(--fit-high)" : "var(--ink-muted)" }}>{done ? "✓" : "○"}</span>
                  <span>{label}</span>
                  <span className="sr-only">{done ? "done" : "not done"}</span>
                </div>
              ))}
            </section>

            <section aria-label="Summary" className="border-y grid grid-cols-2 sm:grid-cols-5" style={line}>
              {[
                ["Applied", s.applied],
                ["Tracked", s.total],
                ["Shortlisted, not applied", s.byStatus.Shortlisted ?? 0],
                ["Interviews", s.byStatus.Interview ?? 0],
                ["Offers", s.byStatus.Offer ?? 0],
              ].map(([label, n]) => (
                <div key={label} className="px-4 py-4 border-l first:border-l-0" style={line}>
                  <span className="font-mono-label" style={muted}>{label}</span>
                  <span className="block font-display text-4xl font-light tabular mt-2 leading-none">{n}</span>
                </div>
              ))}
            </section>

            {s.applied > 0 && (
              <p className="text-sm" style={muted}>
                Applied by portal:{" "}
                {Object.entries(s.byPortal).filter(([, n]) => n).map(([p, n]) => `${p} ${n}`).join(", ")}
              </p>
            )}

            {shortlisted.length > 0 && (
              <p className="text-sm">
                <strong>{`${shortlisted.length} shortlisted job${shortlisted.length === 1 ? "" : "s"}`}</strong>{" "}
                not applied to yet. To approve, tell Claude which ones, for example &ldquo;Apply to 1, 2 and 5&rdquo;.
              </p>
            )}

            <section aria-label="Tracker">
              {rows.length === 0 ? (
                <p className="text-sm" style={muted}>No jobs yet. Ask Claude: &ldquo;Find me new jobs&rdquo;.</p>
              ) : (
                <div className="overflow-x-auto border rounded-[6px]" style={line}>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left" style={muted}>
                        {["#", "Role", "Company", "Location", "Mode", "Portal", "Status", "Applied", "Follow-up", ""].map((h) => (
                          <th key={h} scope="col" className="px-3 py-2 font-normal border-b" style={line}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r["#"]} className="border-b last:border-b-0 align-top" style={line}>
                          <td className="px-3 py-2 tabular">{r["#"]}</td>
                          <td className="px-3 py-2 min-w-[260px]">
                            <span className="font-semibold">{r.Role}</span>
                            {r["Why it fits"] && <span className="block text-xs mt-0.5 line-clamp-2" title={r["Why it fits"]} style={muted}>{r["Why it fits"]}</span>}
                          </td>
                          <td className="px-3 py-2">{r.Company}</td>
                          <td className="px-3 py-2">{r.Location}</td>
                          <td className="px-3 py-2">{r["Work mode"]}</td>
                          <td className="px-3 py-2">{r.Portal}</td>
                          <td className="px-3 py-2">
                            <span style={{ color: r.Status === "Failed" || r.Status === "Rejected" ? "var(--fit-low)" : STATUSES.slice(1).includes(r.Status) ? "var(--fit-high)" : "inherit" }}>
                              {STATUSES.includes(r.Status) ? r.Status : r.Status || "—"}
                            </span>
                            {r.Status !== "Applied" && r.Notes && <span className="block text-xs mt-0.5 line-clamp-2 min-w-[160px]" title={r.Notes} style={muted}>{r.Notes}</span>}
                          </td>
                          <td className="px-3 py-2 tabular whitespace-nowrap">{r["Date applied"] || "—"}</td>
                          <td className="px-3 py-2 tabular whitespace-nowrap">{r["Follow-up date"] || "—"}</td>
                          <td className="px-3 py-2">
                            {r["Job link"] && (
                              <a href={r["Job link"]} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 link-underline">
                                Open <ArrowUpRight size={12} aria-hidden />
                                <span className="sr-only">{r.Role} at {r.Company}</span>
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {data.latestReport && (
              <section aria-label="Latest report" className="space-y-3">
                <h2 className="font-semibold">Latest run: {data.latestReport.name.replace(/\.md$/, "")}</h2>
                <FormattedMarkdown content={data.latestReport.text} isDark={theme === "ink"} />
              </section>
            )}
          </>
        )}
      </div>
    </SalvoConnectionGuard>
  );
}
