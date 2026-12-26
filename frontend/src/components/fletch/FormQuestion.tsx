"use client";

import React, { useId, useState } from "react";
import type { AutopilotAsk } from "@/lib/fletchClient";

type Value = string | string[] | null;

/** One question from an application form that only the user can answer. `null` leaves it to them, in the form. */
export default function FormQuestion({ ask, onAnswer }: { ask: AutopilotAsk; onAnswer: (value: Value) => Promise<void> }) {
  const { question, suggestion } = ask;
  const id = useId();
  const [text, setText] = useState(typeof suggestion === "string" ? suggestion : "");
  const [ticked, setTicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const send = async (value: Value) => {
    setBusy(true);
    await onAnswer(value);
    setBusy(false);
  };

  const suggested = ([] as string[]).concat(suggestion ?? []);
  const asButtons = question.type === "select" && question.options.length <= 6;
  const box = "w-full rounded-lg border bg-white px-3 py-2 text-[15px]";
  const boxStyle = { borderColor: "var(--rule)" };

  return (
    <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-2 p-0 font-semibold" id={id}>
        {question.label}
      </legend>

      {asButtons && (
        <div className="flex flex-wrap gap-2">
          {question.options.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => send(o)}
              className="btn-line min-h-[44px]"
              style={suggested.includes(o) ? { boxShadow: "0 0 0 2px var(--ink)" } : undefined}
            >
              {o}
              {suggested.includes(o) && <span className="text-[13px] font-normal"> · Suggested</span>}
            </button>
          ))}
        </div>
      )}

      {question.type === "select" && !asButtons && (
        <select aria-labelledby={id} defaultValue="" onChange={(e) => send(e.target.value)} className={`${box} min-h-[44px]`} style={boxStyle}>
          <option value="" disabled>
            {suggested.length ? `Choose one (suggested: ${suggested[0]})` : "Choose one"}
          </option>
          {question.options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      )}

      {question.type === "multi" && (
        <div className="space-y-1">
          {question.options.map((o) => (
            <label key={o} className="flex min-h-[36px] items-center gap-2">
              <input type="checkbox" checked={ticked.includes(o)} onChange={(e) => setTicked(e.target.checked ? [...ticked, o] : ticked.filter((x) => x !== o))} />
              <span>
                {o}
                {suggested.includes(o) && <span className="text-[13px]" style={{ color: "var(--muted)" }}> · Suggested</span>}
              </span>
            </label>
          ))}
          <button type="button" disabled={!ticked.length} onClick={() => send(ticked)} className="btn-line min-h-[44px] disabled:opacity-50">
            Use these
          </button>
        </div>
      )}

      {(question.type === "text" || question.type === "textarea") && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) send(text.trim());
          }}
        >
          {question.type === "text" ? (
            <input type="text" aria-labelledby={id} value={text} onChange={(e) => setText(e.target.value)} className={box} style={boxStyle} />
          ) : (
            <textarea rows={3} aria-labelledby={id} value={text} onChange={(e) => setText(e.target.value)} className={box} style={boxStyle} />
          )}
          <button type="submit" disabled={!text.trim()} className="btn-line min-h-[44px] disabled:opacity-50">
            Use this answer
          </button>
        </form>
      )}

      <button type="button" onClick={() => send(null)} className="mt-1 min-h-[36px] cursor-pointer border-0 bg-transparent p-0 text-[14px] underline" style={{ color: "var(--muted)" }}>
        I&apos;ll answer this in the form
      </button>
    </fieldset>
  );
}
