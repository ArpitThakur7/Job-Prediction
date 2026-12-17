"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Download, FileText, LayoutGrid, List, NotebookPen, RefreshCw, Search, X } from "lucide-react";
import { salvoClient, ApplicationRecord, SalvoApiError } from "@/lib/salvoClient";
import { bandBadgeStyle, bandFor } from "@/lib/jobScore";
import SalvoConnectionGuard from "@/components/salvo/SalvoConnectionGuard";
import { useToast } from "@/context/ToastContext";
import { playPixelFx, PixelFxKind } from "@/components/fx/pixelFx";

type Status = ApplicationRecord["status"];

// Every status the engine accepts (engine/lib/sheet-columns.mjs), in pipeline order.
const STAGES: { key: Status; label: string; color: string }[] = [
  { key: "discovered", label: "Discovered", color: "var(--band-below)" },
  { key: "prepared", label: "Prepared", color: "var(--band-fair)" },
  { key: "applied", label: "Applied", color: "var(--band-strong)" },
  { key: "interview", label: "Interview", color: "var(--ink)" },
  { key: "offer", label: "Offer", color: "var(--band-good)" },
  { key: "rejected", label: "Rejected", color: "var(--muted)" },
  { key: "closed", label: "Closed", color: "var(--muted)" },
];

const FX_FOR: Partial<Record<Status, PixelFxKind>> = { applied: "applied", interview: "interview", offer: "offer", rejected: "closed", closed: "closed" };

const statusOf = (a: ApplicationRecord): Status => {
  const s = (a.status || "discovered").toLowerCase() as Status;
  return STAGES.some((x) => x.key === s) ? s : "discovered";
};

/** The sheet keeps the 0–5 rule score; show it out of 100 like the job feed does. */
const fitOf = (a: ApplicationRecord) => {
  const s = Number(a.score) || 0;
  return Math.round(s <= 5 ? (s / 5) * 100 : s);
};

const shortDate = (v?: string) => {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? v : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

export default function ApplicationsTrackerPage() {
  const { addToast } = useToast();
  const [sheets, setSheets] = useState<Record<string, ApplicationRecord[]>>({});
  const [sheet, setSheet] = useState("Applications");
  const [view, setView] = useState<"board" | "list">("board");
  const [search, setSearch] = useState("");
  const [stage, setStage] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);

  const fetchSheets = useCallback(
    () =>
      salvoClient
        .getApplications()
        .then((data) => setSheets(data.sheets || {}))
        .catch((err) => {
          if (!(err instanceof SalvoApiError && err.isOffline)) {
            addToast({ type: "error", title: "Couldn't load the tracker", message: (err as Error).message });
          }
        })
        .finally(() => setLoading(false)),
    [addToast]
  );
  const refresh = () => {
    setLoading(true);
    fetchSheets();
  };

  useEffect(() => {
    fetchSheets();
  }, [fetchSheets]);

  const all = useMemo(() => sheets[sheet] || [], [sheets, sheet]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(STAGES.map((s) => [s.key, 0])) as Record<Status, number>;
    all.forEach((a) => c[statusOf(a)]++);
    return c;
  }, [all]);

  const q = search.trim().toLowerCase();
  const shown = all.filter(
    (a) => (!q || `${a.company} ${a.title}`.toLowerCase().includes(q)) && (!stage || statusOf(a) === stage)
  );

  const patchLocal = (url: string, fields: Partial<ApplicationRecord>) =>
    setSheets((prev) => ({ ...prev, [sheet]: (prev[sheet] || []).map((a) => (a.url === url ? { ...a, ...fields } : a)) }));

  const moveTo = async (url: string, next: Status) => {
    const before = all.find((a) => a.url === url);
    if (!before || statusOf(before) === next) return;
    // Moving to Applied stamps today's date once, so the sheet records when it went out.
    const stamp = next === "applied" && !before.appliedOn ? new Date().toLocaleDateString("en-CA") : null;
    patchLocal(url, { status: next, ...(stamp ? { appliedOn: stamp } : {}) });
    const fx = FX_FOR[next];
    if (fx) requestAnimationFrame(() => playPixelFx(fx, document.querySelector(`[data-app="${CSS.escape(url)}"]`), false));
    try {
      await salvoClient.patchApplication(url, "status", next, sheet);
      if (stamp) await salvoClient.patchApplication(url, "appliedOn", stamp, sheet);
    } catch (err) {
      patchLocal(url, { status: before.status, appliedOn: before.appliedOn });
      addToast({ type: "error", title: "Couldn't move it", message: (err as Error).message });
    }
  };

  const saveNote = async (url: string, notes: string) => {
    const before = all.find((a) => a.url === url);
    if (!before) return;
    setEditing(null);
    if ((before.notes || "") === notes) return;
    patchLocal(url, { notes });
    try {
      await salvoClient.patchApplication(url, "notes", notes, sheet);
    } catch (err) {
      patchLocal(url, { notes: before.notes });
      addToast({ type: "error", title: "Couldn't save the note", message: (err as Error).message });
    }
  };

  const cardProps = { editing, setEditing, moveTo, saveNote };
  const sheetNames = Object.keys(sheets);

  return (
    <SalvoConnectionGuard>
      <div className="max-w-[1400px] mx-auto space-y-8 pb-10">
        {/* Pipeline: each stage is a count and a filter */}
        <section aria-label="Pipeline" className="border-y" style={{ borderColor: "var(--line)" }}>
          <ol className="grid grid-cols-4 sm:grid-cols-7">
            {STAGES.map((s, i) => {
              const on = stage === s.key;
              return (
                <li key={s.key} className={`border-b sm:border-b-0 ${i % 4 ? "border-l" : ""} sm:border-l sm:first:border-l-0`} style={{ borderColor: "var(--line)" }}>
                  <button
                    onClick={() => setStage(on ? null : s.key)}
                    aria-pressed={on}
                    className="w-full min-h-[44px] text-left px-3 sm:px-4 py-4 transition-colors"
                    style={on ? { background: "var(--ink)", color: "var(--paper)" } : undefined}
                  >
                    <span className="flex items-center gap-1.5 font-mono-label" style={{ color: on ? "inherit" : "var(--ink-muted)" }}>
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: on ? "currentColor" : s.color }} />
                      {s.label}
                    </span>
                    <span className="block font-display text-4xl font-black tabular mt-2 leading-none">{loading ? "—" : counts[s.key]}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative flex-1 min-w-[220px] max-w-md">
            <span className="sr-only">Search companies and roles</span>
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--ink-muted)" }} aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search companies and roles"
              className="w-full pl-9 pr-3 py-2.5 rounded-[6px] border bg-transparent text-sm outline-none focus-visible:border-[var(--ink)]"
              style={{ borderColor: "var(--line)" }}
            />
          </label>

          {sheetNames.length > 1 && <Segmented label="Sheet" value={sheet} onChange={(v) => { setSheet(v); setStage(null); setEditing(null); }} options={sheetNames.map((n) => ({ value: n, label: n }))} />}

          <Segmented
            label="View"
            value={view}
            onChange={(v) => setView(v as "board" | "list")}
            options={[
              { value: "board", label: "Board", icon: <LayoutGrid size={14} aria-hidden /> },
              { value: "list", label: "List", icon: <List size={14} aria-hidden /> },
            ]}
          />

          <div className="flex items-center gap-2 ml-auto">
            <button onClick={refresh} className="btn-line !py-2 !px-3 text-sm" disabled={loading}>
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden /> Refresh
            </button>
            <a href={salvoClient.getExportUrl("xlsx")} download="applications.xlsx" className="btn-ink !py-2 !px-3 text-sm">
              <Download size={14} aria-hidden /> Excel
            </a>
            <a href={salvoClient.getExportUrl("csv")} download="applications.csv" className="btn-line !py-2 !px-3 text-sm">
              CSV
            </a>
          </div>
        </div>

        {stage && (
          <p className="text-sm flex items-center gap-2" style={{ color: "var(--ink-muted)" }}>
            Showing {STAGES.find((s) => s.key === stage)?.label.toLowerCase()} only.
            <button onClick={() => setStage(null)} className="link-underline font-semibold" style={{ color: "var(--ink)" }}>
              Show all
            </button>
          </p>
        )}

        {/* Content */}
        {loading ? (
          <div className="grid grid-flow-col auto-cols-[minmax(250px,1fr)] gap-4 overflow-hidden" aria-busy="true">
            {STAGES.slice(0, 5).map((s) => (
              <div key={s.key} className="h-[360px] rounded-[6px] animate-pulse" style={{ background: "color-mix(in srgb, var(--ink) 4%, transparent)" }} />
            ))}
          </div>
        ) : all.length === 0 ? (
          <Empty title="Nothing tracked yet" body="Every scan adds the jobs it keeps to this tracker. Run one and they'll show up here as Discovered.">
            <Link href="/jobs?scan=1" className="btn-ink min-h-[44px] no-underline">Scan job boards</Link>
          </Empty>
        ) : shown.length === 0 ? (
          <Empty title="No matches" body={q ? `Nothing in this sheet matches “${search.trim()}”.` : "No applications at this stage yet."}>
            <button onClick={() => { setSearch(""); setStage(null); }} className="btn-line">Clear filters</button>
          </Empty>
        ) : view === "board" ? (
          <Board apps={shown} only={stage} {...cardProps} />
        ) : (
          <ListView apps={shown} {...cardProps} />
        )}
      </div>
    </SalvoConnectionGuard>
  );
}

type RowActions = {
  editing: string | null;
  setEditing: (url: string | null) => void;
  moveTo: (url: string, next: Status) => void;
  saveNote: (url: string, notes: string) => void;
};

/* ── Board ───────────────────────────────────────────────────── */

function Board({ apps, only, ...actions }: { apps: ApplicationRecord[]; only: Status | null } & RowActions) {
  const [over, setOver] = useState<Status | null>(null);
  const columns = only ? STAGES.filter((s) => s.key === only) : STAGES;

  return (
    <div className="grid grid-flow-col auto-cols-[minmax(260px,1fr)] gap-4 overflow-x-auto pb-3 -mx-1 px-1 snap-x" data-lenis-prevent-horizontal>
      {columns.map((s) => {
        const items = apps.filter((a) => statusOf(a) === s.key);
        return (
          <section
            key={s.key}
            aria-label={s.label}
            className="snap-start flex flex-col rounded-[14px] border min-h-[320px] transition-colors"
            style={{ borderColor: over === s.key ? "var(--ink)" : "var(--rule)", background: over === s.key ? "#F3F7FA" : "var(--panel)" }}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(s.key);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const url = e.dataTransfer.getData("text/plain");
              if (url) actions.moveTo(url, s.key);
            }}
          >
            <header className="flex items-center justify-between px-3 py-2.5 border-b" style={{ borderColor: "var(--line)" }}>
              <h2 className="m-0 flex items-center gap-2 font-sans text-[15px] font-semibold" style={{ color: "var(--ink)" }}>
                <span className="w-2 h-2 rounded-full" style={{ background: s.color }} />
                {s.label}
              </h2>
              <span className="font-mono-label tabular" style={{ color: "var(--ink-muted)" }}>{items.length}</span>
            </header>
            <ul className="flex-1 p-2 space-y-2">
              {items.map((a) => (
                <li key={a.url}>
                  <Card app={a} {...actions} />
                </li>
              ))}
              {items.length === 0 && (
                <li className="h-20 grid place-items-center text-xs rounded-[4px] border border-dashed" style={{ color: "var(--ink-muted)", borderColor: "var(--line)" }}>
                  Drop a card here
                </li>
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Card({ app, editing, setEditing, moveTo, saveNote }: { app: ApplicationRecord } & RowActions) {
  const status = statusOf(app);
  const fit = fitOf(app);
  const color = STAGES.find((s) => s.key === status)?.color;
  return (
    <article
      data-app={app.url}
      draggable={editing !== app.url}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", app.url);
        e.dataTransfer.effectAllowed = "move";
      }}
      className="relative rounded-[10px] border p-3 pl-4 space-y-2 cursor-grab active:cursor-grabbing"
      style={{ background: "var(--page)", borderColor: "var(--rule)" }}
    >
      <span aria-hidden className="absolute left-0 top-3 bottom-3 w-[3px] rounded-r" style={{ background: color }} />
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-[15px] leading-snug line-clamp-2" title={app.title}>{app.title}</h3>
          <p className="text-sm truncate" style={{ color: "var(--ink-muted)" }} title={app.company}>{app.company}</p>
        </div>
        <span className="shrink-0 rounded-md px-1.5 py-1 font-display text-[20px] font-black tabular leading-none" style={bandBadgeStyle(bandFor(fit))} title={`Fit ${fit} out of 100`}>
          {fit}
        </span>
      </div>

      <Meta app={app} />

      {editing === app.url ? (
        <NoteEditor initial={app.notes || ""} onSave={(t) => saveNote(app.url, t)} onCancel={() => setEditing(null)} />
      ) : (
        app.notes && <p className="text-[13px] italic leading-snug line-clamp-3" style={{ color: "var(--ink-muted)" }}>{app.notes}</p>
      )}

      <div className="flex items-center gap-1 pt-2 border-t" style={{ borderColor: "var(--line)" }}>
        <StatusSelect value={status} onChange={(s) => moveTo(app.url, s)} label={`Stage for ${app.title} at ${app.company}`} />
        <IconButton label={app.notes ? "Edit note" : "Add note"} onClick={() => setEditing(app.url)}>
          <NotebookPen size={15} />
        </IconButton>
        <Links app={app} />
      </div>
    </article>
  );
}

/* ── List ────────────────────────────────────────────────────── */

function ListView({ apps, editing, setEditing, moveTo, saveNote }: { apps: ApplicationRecord[] } & RowActions) {
  return (
    <div className="overflow-x-auto border-t" style={{ borderColor: "var(--line)" }}>
      <table className="w-full text-sm min-w-[860px]">
        <thead>
          <tr className="text-left font-mono-label" style={{ color: "var(--ink-muted)" }}>
            {["Fit", "Role", "Stage", "Applied", "Location", "Note", ""].map((h, i) => (
              <th key={i} scope="col" className="font-normal py-3 px-3 border-b" style={{ borderColor: "var(--line)" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {apps.map((a) => {
            const fit = fitOf(a);
            return (
              <tr key={a.url} data-app={a.url} className="match-row align-top border-b" style={{ borderColor: "var(--line)" }}>
                <td className="py-3 px-3">
                  <span className="inline-block rounded-md px-1.5 py-1 font-display text-[20px] font-black tabular leading-none" style={bandBadgeStyle(bandFor(fit))}>{fit}</span>
                </td>
                <td className="py-3 px-3 max-w-[280px]">
                  <span className="block font-semibold leading-snug line-clamp-2" title={a.title}>{a.title}</span>
                  <span className="block truncate" style={{ color: "var(--ink-muted)" }} title={a.company}>{a.company}</span>
                </td>
                <td className="py-3 px-3">
                  <StatusSelect value={statusOf(a)} onChange={(s) => moveTo(a.url, s)} label={`Stage for ${a.title} at ${a.company}`} />
                </td>
                <td className="py-3 px-3 whitespace-nowrap tabular" style={{ color: "var(--ink-muted)" }}>{shortDate(a.appliedOn) || "Not yet"}</td>
                <td className="py-3 px-3 max-w-[180px]" style={{ color: "var(--ink-muted)" }}>
                  <span className="line-clamp-2">{a.location || "Not listed"}</span>
                </td>
                <td className="py-3 px-3 w-[280px]">
                  {editing === a.url ? (
                    <NoteEditor initial={a.notes || ""} onSave={(t) => saveNote(a.url, t)} onCancel={() => setEditing(null)} />
                  ) : (
                    <button onClick={() => setEditing(a.url)} className="text-left w-full line-clamp-2" style={{ color: a.notes ? "var(--ink)" : "var(--ink-muted)" }}>
                      {a.notes || "Add a note"}
                    </button>
                  )}
                </td>
                <td className="py-3 px-3">
                  <div className="flex items-center justify-end gap-1"><Links app={a} /></div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ── Shared pieces ───────────────────────────────────────────── */

function Meta({ app }: { app: ApplicationRecord }) {
  const parts = [app.location, app.appliedOn && `Applied ${shortDate(app.appliedOn)}`].filter(Boolean);
  if (!parts.length) return null;
  return (
    <p className="text-xs line-clamp-1" style={{ color: "var(--ink-muted)" }}>
      {parts.join(", ")}
    </p>
  );
}

function StatusSelect({ value, onChange, label }: { value: Status; onChange: (s: Status) => void; label: string }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as Status)}
      aria-label={label}
      className="font-mono-label rounded-[4px] border bg-transparent px-2 py-1.5 mr-auto cursor-pointer"
      style={{ borderColor: "var(--line)", color: "var(--ink)" }}
    >
      {STAGES.map((s) => (
        <option key={s.key} value={s.key}>{s.label}</option>
      ))}
    </select>
  );
}

function Links({ app }: { app: ApplicationRecord }) {
  return (
    <>
      {app.resumeFileLink && (
        <a href={app.resumeFileLink} target="_blank" rel="noopener noreferrer" className="icon-btn" aria-label="Tailored resume" title="Tailored resume">
          <FileText size={15} />
        </a>
      )}
      {app.coverFileLink && (
        <a href={app.coverFileLink} target="_blank" rel="noopener noreferrer" className="icon-btn font-mono-label !text-[10px]" aria-label="Cover letter" title="Cover letter">
          CL
        </a>
      )}
      <a href={app.url} target="_blank" rel="noopener noreferrer" className="icon-btn" aria-label={`Open the posting for ${app.title}`} title="Open the posting">
        <ArrowUpRight size={16} />
      </a>
    </>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="icon-btn" aria-label={label} title={label}>
      {children}
    </button>
  );
}

function NoteEditor({ initial, onSave, onCancel }: { initial: string; onSave: (t: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  return (
    <div className="space-y-2">
      <textarea
        autoFocus
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSave(text.trim());
        }}
        aria-label="Note"
        placeholder="Who you talked to, what's next"
        className="w-full rounded-[4px] border bg-transparent p-2 text-[13px] leading-snug outline-none focus-visible:border-[var(--ink)] resize-y"
        style={{ borderColor: "var(--line)" }}
      />
      <div className="flex items-center gap-2">
        <button onClick={() => onSave(text.trim())} className="btn-ink !py-1.5 !px-3 text-xs">Save</button>
        <button onClick={onCancel} className="btn-line !py-1.5 !px-3 text-xs">
          <X size={12} aria-hidden /> Cancel
        </button>
        <span className="font-mono-label ml-auto hidden sm:inline" style={{ color: "var(--ink-muted)" }}>Ctrl + Enter</span>
      </div>
    </div>
  );
}

function Segmented({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string; icon?: React.ReactNode }[] }) {
  return (
    <div role="group" aria-label={label} className="flex items-center p-0.5 rounded-[6px] border" style={{ borderColor: "var(--line)" }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            onClick={() => onChange(o.value)}
            aria-pressed={on}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] text-sm font-medium transition-colors"
            style={on ? { background: "var(--ink)", color: "var(--paper)" } : { color: "var(--ink-muted)" }}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function Empty({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="py-16 max-w-md space-y-3">
      <p className="m-0 font-display text-[32px] font-extrabold">{title}</p>
      <p style={{ color: "var(--ink-muted)" }}>{body}</p>
      <div className="pt-2">{children}</div>
    </div>
  );
}
