"use client";

import React from "react";
import { useApp, ThemeType } from "@/context/AppContext";

const options: { id: ThemeType; name: string }[] = [
  { id: "paper", name: "Paper" },
  { id: "ink", name: "Ink" },
];

export default function ThemeSwitcher() {
  const { theme, setTheme } = useApp();

  return (
    <div className="flex items-center p-0.5 rounded-[6px] border" style={{ borderColor: "var(--line)" }} role="group" aria-label="Colour theme">
      {options.map((t) => {
        const active = theme === t.id;
        return (
          <button
            key={t.id}
            onClick={() => setTheme(t.id)}
            aria-pressed={active}
            className="font-mono-label px-3 py-1.5 rounded-[4px] transition-colors touch-manipulation"
            style={active ? { background: "var(--ink)", color: "var(--paper)" } : { color: "var(--ink-muted)" }}
          >
            {t.name}
          </button>
        );
      })}
    </div>
  );
}
