"use client";

import React, { useState, useEffect, useCallback } from "react";
import { fletchClient } from "@/lib/fletchClient";
import FletchConnectionGuard from "@/components/fletch/FletchConnectionGuard";
import { useToast } from "@/context/ToastContext";

type Health = { status?: string; providersCount?: number; excelStoreConnected?: boolean } | null;
type ProviderHealth = { healthy: number; total: number; providers: { name: string; status: string; error?: string; latency: number | null }[] } | null;

const list = (s: string, sep: RegExp) => s.split(sep).map((x) => x.trim()).filter(Boolean);

/** A complete profile from the short form; the rest takes the example profile's defaults (engine/config/profile.example.yaml). */
function buildProfile(f: { name: string; email: string; titles: string; skills: string; minYears: string; maxYears: string; remoteOnly: boolean; places: string }) {
  return {
    identity: { name: f.name.trim(), email: f.email.trim(), location: list(f.places, /,/)[0] || "" },
    target: {
      titles: list(f.titles, /\n|,/).map((t) => t.toLowerCase()),
      internship_titles: ["intern", "internship", "new grad", "graduate engineer", "entry level"],
      exclude_titles: ["senior", "staff", "principal", "director", "manager", "lead engineer"],
      tech_domain_markers: ["software", "developer", "engineer", "engineering", "backend", "full stack", "devops", "cloud", "data", "machine learning"],
      min_years_experience: Number(f.minYears) || 0,
      max_years_experience: Number(f.maxYears) || 0,
    },
    location: { remote_only: f.remoteOnly, allow: ["remote", "worldwide", "anywhere", ...list(f.places, /,/).map((p) => p.toLowerCase())], deny: [] },
    compensation: { deny: ["unpaid internship", "no compensation", "no stipend", "volunteer position"] },
    preference: { prefer_yc: false, boost_keywords: [], penalty_keywords: [] },
    skills: { primary: list(f.skills, /,/).map((s) => s.toLowerCase()), secondary: [] },
    scoring: { apply_min: 1.5, review_min: 1.0, daily_apply_target: 25, max_per_company: 3 },
    freshness_days: 30,
  };
}

const panel = "rounded-[20px] border bg-white p-6";
const input = "min-h-[44px] w-full rounded-xl border bg-white px-4 text-[15px]";

export default function FletchSettingsPage() {
  const { addToast } = useToast();
  const [profileText, setProfileText] = useState("");
  const [missing, setMissing] = useState(false);
  const [health, setHealth] = useState<Health>(null);
  const [providerHealth, setProviderHealth] = useState<ProviderHealth>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", titles: "", skills: "", minYears: "0", maxYears: "2", remoteOnly: false, places: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    const hData = await fletchClient.getHealth().catch(() => null);
    setHealth(hData);
    try {
      const pData = await fletchClient.getProfile();
      const has = pData?.profile && Object.keys(pData.profile).length > 0;
      setMissing(!has);
      setProfileText(has ? JSON.stringify(pData.profile, null, 2) : "");
    } catch {
      // The engine answers 500 when config/profile.yaml doesn't exist yet.
      setMissing(hData?.status === "online");
    }
    if (hData?.status === "online") fletchClient.getProviderHealth().then(setProviderHealth).catch(() => {});
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once on mount
    loadData();
  }, [loadData]);

  const save = useCallback(
    async (profile: unknown) => {
      setSaving(true);
      setError(null);
      try {
        await fletchClient.updateProfile(profile);
        addToast({ type: "success", title: "Preferences saved", message: "The next scan uses them." });
        await loadData();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setSaving(false);
      }
    },
    [addToast, loadData]
  );

  const saveEditor = useCallback(() => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(profileText);
    } catch (err) {
      setError(`That isn't valid JSON: ${(err as Error).message}`);
      return;
    }
    save(parsed);
  }, [profileText, save]);

  // Ctrl+S / Cmd+S saves the editor.
  useEffect(() => {
    if (missing) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        saveEditor();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saveEditor, missing]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  const online = health?.status === "online";

  return (
    <FletchConnectionGuard>
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="m-0" style={{ color: "var(--muted)" }}>
              What the scan looks for: roles, skills, experience and where you can work.
            </p>
          </div>
          <button type="button" onClick={loadData} className="btn-line min-h-[44px]">Check again</button>
        </header>

        {error && <p role="alert" className="m-0 rounded-xl border bg-white p-3" style={{ borderColor: "var(--band-fair)" }}>{error}</p>}

        {loading ? (
          <p role="status" style={{ color: "var(--muted)" }}>Loading your preferences.</p>
        ) : missing ? (
          <form
            className={`${panel} space-y-4`}
            style={{ borderColor: "var(--rule)" }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!list(form.titles, /\n|,/).length) return setError("Add at least one job title to search for.");
              save(buildProfile(form));
            }}
          >
            <div>
              <h2 className="m-0 text-[30px] font-extrabold leading-none">Set up your job preferences</h2>
              <p className="m-0 mt-1" style={{ color: "var(--muted)" }}>
                Scans need these first. You can fine-tune everything afterwards.
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="space-y-1 text-[15px] font-semibold">
                <span className="block">Your name</span>
                <input className={input} style={{ borderColor: "var(--rule)" }} value={form.name} onChange={set("name")} autoComplete="name" />
              </label>
              <label className="space-y-1 text-[15px] font-semibold">
                <span className="block">Email</span>
                <input className={input} style={{ borderColor: "var(--rule)" }} type="email" value={form.email} onChange={set("email")} autoComplete="email" />
              </label>
            </div>
            <label className="block space-y-1 text-[15px] font-semibold">
              <span className="block">Job titles to search for, one per line</span>
              <textarea className={`${input} min-h-[100px] py-3`} style={{ borderColor: "var(--rule)" }} value={form.titles} onChange={set("titles")} placeholder={"software engineer\nbackend developer"} required />
            </label>
            <label className="block space-y-1 text-[15px] font-semibold">
              <span className="block">Your main skills, separated by commas</span>
              <input className={input} style={{ borderColor: "var(--rule)" }} value={form.skills} onChange={set("skills")} placeholder="python, react, sql" />
            </label>
            <fieldset className="m-0 grid gap-4 border-0 p-0 md:grid-cols-2">
              <legend className="mb-2 text-[15px] font-semibold">Years of experience the job asks for</legend>
              <label className="space-y-1 text-[15px]">
                <span className="block">At least</span>
                <input className={input} style={{ borderColor: "var(--rule)" }} type="number" min={0} max={40} value={form.minYears} onChange={set("minYears")} />
              </label>
              <label className="space-y-1 text-[15px]">
                <span className="block">At most</span>
                <input className={input} style={{ borderColor: "var(--rule)" }} type="number" min={0} max={40} value={form.maxYears} onChange={set("maxYears")} />
              </label>
            </fieldset>
            <label className="block space-y-1 text-[15px] font-semibold">
              <span className="block">Cities or countries you can work in, separated by commas</span>
              <input className={input} style={{ borderColor: "var(--rule)" }} value={form.places} onChange={set("places")} placeholder="bengaluru, india" />
            </label>
            <label className="flex min-h-[44px] items-center gap-3 text-[15px]">
              <input type="checkbox" className="h-5 w-5" checked={form.remoteOnly} onChange={set("remoteOnly")} />
              Remote jobs only
            </label>
            <button type="submit" disabled={saving} className="btn-ink min-h-[44px] disabled:opacity-60">
              {saving ? "Saving" : "Save preferences"}
            </button>
          </form>
        ) : (
          <section className={`${panel} space-y-3`} style={{ borderColor: "var(--rule)" }} aria-labelledby="all-prefs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="all-prefs" className="m-0 text-[26px] font-extrabold leading-none">All preferences</h2>
                <p className="m-0 mt-1" style={{ color: "var(--muted)" }}>
                  Saved to config/profile.yaml. Edit the JSON, then save (Ctrl + S works too).
                </p>
              </div>
              <button type="button" onClick={saveEditor} disabled={saving} className="btn-ink min-h-[44px] disabled:opacity-60">
                {saving ? "Saving" : "Save preferences"}
              </button>
            </div>
            <label htmlFor="profile-json" className="sr-only">Preferences as JSON</label>
            <textarea
              id="profile-json"
              value={profileText}
              onChange={(e) => setProfileText(e.target.value)}
              rows={22}
              spellCheck={false}
              className="w-full resize-y rounded-xl border p-4 font-mono text-[13px] leading-relaxed"
              style={{ borderColor: "var(--rule)", background: "var(--page)" }}
            />
          </section>
        )}

        <section className={panel} style={{ borderColor: "var(--rule)" }} aria-labelledby="engine">
          <h2 id="engine" className="m-0 mb-3 text-[26px] font-extrabold leading-none">Job engine</h2>
          <ul className="m-0 grid list-none gap-2 p-0 text-[15px] md:grid-cols-2">
            <li>Status: {online ? "running" : "not running"}</li>
            <li>Tracker file: {health?.excelStoreConnected ? "applications.xlsx is connected" : "not connected"}</li>
            <li>Job boards: {health?.providersCount ?? "unknown"}</li>
            <li>Applications are never submitted for you</li>
          </ul>
          {providerHealth?.providers && (
            <>
              <h3 className="m-0 mb-2 mt-5 text-[20px] font-extrabold">
                Job boards working: {providerHealth.healthy} of {providerHealth.total}
              </h3>
              <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 text-[14px] md:grid-cols-4">
                {providerHealth.providers.map((p) => (
                  <li key={p.name} className="flex items-center gap-2 capitalize">
                    <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.status === "available" ? "var(--band-good)" : "var(--band-below)" }} />
                    <span className="truncate" title={p.status === "available" ? "Working" : p.error || "Not working"}>
                      {p.name}
                      <span className="sr-only">{p.status === "available" ? ", working" : ", not working"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </FletchConnectionGuard>
  );
}
