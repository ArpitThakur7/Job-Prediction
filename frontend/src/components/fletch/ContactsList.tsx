"use client";

import React, { useState } from "react";
import { ExternalLink, Mail, RefreshCw } from "lucide-react";
import { fletchClient, FletchApiError, CompanyContacts } from "@/lib/fletchClient";

/** Who hires at the company: names and emails from public pages, plus LinkedIn searches you open yourself. */
export const ContactsList: React.FC<{ jobUrl: string; initial?: CompanyContacts | null }> = ({ jobUrl, initial = null }) => {
  const [contacts, setContacts] = useState<CompanyContacts | null>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (refresh = false) => {
    setLoading(true);
    setError(null);
    try {
      setContacts(await fletchClient.getContacts(jobUrl, refresh));
    } catch (e) {
      setError(
        e instanceof FletchApiError && e.isOffline
          ? "The job engine isn't running. Start it, then try again."
          : e instanceof Error
            ? e.message
            : "Couldn't look up contacts."
      );
    } finally {
      setLoading(false);
    }
  };

  if (!contacts) {
    return (
      <div className="space-y-2">
        <button type="button" onClick={() => load()} disabled={loading} className="btn-line min-h-[44px] disabled:opacity-60">
          {loading ? "Looking at the company's site" : "Find hiring contacts"}
        </button>
        {error && <p role="alert" className="m-0 text-[14px]" style={{ color: "#D92D20" }}>{error}</p>}
      </div>
    );
  }

  const link = "inline-flex min-h-[36px] items-center gap-1 font-semibold underline underline-offset-4";
  return (
    <div className="space-y-3 text-[15px]">
      <p className="m-0" style={{ color: "var(--muted)" }}>
        {contacts.website ? (
          <>
            From{" "}
            <a href={contacts.website} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              {contacts.website.replace(/^https?:\/\//, "")}
            </a>{" "}
            and the job post.
          </>
        ) : (
          "Couldn't find the company's website, so only the job post was checked."
        )}
      </p>

      {contacts.people.length > 0 && (
        <ul className="m-0 list-none space-y-1.5 p-0">
          {contacts.people.map((p) => (
            <li key={p.name} className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold">{p.name}</span>
              <span style={{ color: "var(--muted)" }}>{p.role}</span>
              <a href={p.linkedin} target="_blank" rel="noopener noreferrer" className={link}>
                LinkedIn <ExternalLink size={13} aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}

      {contacts.emails.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-x-4 p-0">
          {contacts.emails.map((e) => (
            <li key={e.email}>
              <a href={`mailto:${e.email}`} className={link} title={`Found on ${e.source}`}>
                <Mail size={14} aria-hidden /> {e.email}
              </a>
            </li>
          ))}
        </ul>
      )}

      {!contacts.people.length && !contacts.emails.length && (
        <p className="m-0">No names or emails on their public pages. Try the LinkedIn searches below.</p>
      )}

      <div>
        <p className="m-0 mb-1 font-semibold">Search LinkedIn</p>
        <ul className="m-0 flex list-none flex-wrap gap-x-4 p-0">
          {contacts.searchLinks.map((l) => (
            <li key={l.label}>
              <a href={l.url} target="_blank" rel="noopener noreferrer" className={link}>
                {l.label} <ExternalLink size={13} aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </div>

      <button type="button" onClick={() => load(true)} disabled={loading} className="inline-flex min-h-[36px] items-center gap-1.5 text-[14px] underline underline-offset-4 disabled:opacity-60">
        <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden /> Look again
      </button>
      {error && <p role="alert" className="m-0 text-[14px]" style={{ color: "#D92D20" }}>{error}</p>}
    </div>
  );
};

export default ContactsList;
