"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";

export default function Settings() {
  const {
    groqApiKey,
    pineconeApiKey,
    openaiApiKey,
    anthropicApiKey,
    geminiApiKey,
    openrouterApiKey,
    primaryProvider,
    infraStatus,
    setGroqApiKey,
    setPineconeApiKey,
    setOpenaiApiKey,
    setAnthropicApiKey,
    setGeminiApiKey,
    setOpenrouterApiKey,
    setPrimaryProvider,
    refreshDiagnostics,
  } = useApp();

  const [groqInput, setGroqInput] = useState<string>(groqApiKey);
  const [pineconeInput, setPineconeInput] = useState<string>(pineconeApiKey);
  const [openaiInput, setOpenaiInput] = useState<string>(openaiApiKey);
  const [anthropicInput, setAnthropicInput] = useState<string>(anthropicApiKey);
  const [geminiInput, setGeminiInput] = useState<string>(geminiApiKey);
  const [openrouterInput, setOpenrouterInput] = useState<string>(openrouterApiKey);

  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const handleSaveKeys = (e: React.FormEvent) => {
    e.preventDefault();
    setGroqApiKey(groqInput);
    setPineconeApiKey(pineconeInput);
    setOpenaiApiKey(openaiInput);
    setAnthropicApiKey(anthropicInput);
    setGeminiApiKey(geminiInput);
    setOpenrouterApiKey(openrouterInput);

    setSaveSuccess("Keys saved.");
    setTimeout(() => setSaveSuccess(null), 3000);
    refreshDiagnostics();
  };

  const handleRefreshDiagnostics = async () => {
    setRefreshing(true);
    await refreshDiagnostics();
    setRefreshing(false);
  };

  const providers = [
    { id: "groq", name: "Groq (LLaMA 3.3)", free: true, active: infraStatus.groq },
    { id: "gemini", name: "Gemini (1.5 Flash)", free: true, active: infraStatus.gemini },
    { id: "openrouter", name: "OpenRouter (Free Tier)", free: true, active: infraStatus.openrouter },
    { id: "openai", name: "OpenAI (GPT-4o)", free: false, active: infraStatus.openai },
    { id: "anthropic", name: "Anthropic (Claude)", free: false, active: infraStatus.anthropic },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header>
        <p className="m-0" style={{ color: "var(--muted)" }}>AI keys for the coach and resume tools, and which provider answers first.</p>
      </header>

      <section aria-labelledby="provider" className="rounded-[20px] border bg-white p-6" style={{ borderColor: "var(--rule)" }}>
        <h2 id="provider" className="m-0 text-[26px] font-extrabold leading-none">Which AI answers first</h2>
        <p className="m-0 mb-4 mt-1" style={{ color: "var(--muted)" }}>
          If it&apos;s rate limited or fails, the next provider with a key takes over.
        </p>
        <div role="radiogroup" aria-labelledby="provider" className="flex flex-wrap gap-2">
          {providers.map((p) => {
            const on = primaryProvider === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPrimaryProvider(p.id)}
                className="min-h-[44px] rounded-xl border px-4 text-[15px] font-semibold transition-colors"
                style={on ? { background: "var(--ink)", color: "#fff", borderColor: "var(--ink)" } : { borderColor: "var(--rule)" }}
              >
                {p.name}
                <span className="ml-2 text-[13px] font-normal" style={{ color: on ? "#fff" : "var(--muted)" }}>
                  {p.active ? "ready" : "no key"}{p.free ? ", free" : ""}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section aria-labelledby="keys" className="space-y-4 rounded-[20px] border bg-white p-6 lg:col-span-8" style={{ borderColor: "var(--rule)" }}>
          <div>
            <h2 id="keys" className="m-0 text-[26px] font-extrabold leading-none">AI keys</h2>
            <p className="m-0 mt-1" style={{ color: "var(--muted)" }}>Saved in this browser and sent only to this app&apos;s backend.</p>
          </div>

          {saveSuccess && <p role="status" className="m-0 font-semibold">{saveSuccess}</p>}

          <form onSubmit={handleSaveKeys} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="key-groq" className="block text-[15px] font-semibold">Groq key</label>
                <p id="hint-groq" className="m-0 text-[13px]" style={{ color: "var(--muted)" }}>Free tier, fast</p>
                <input
                  id="key-groq"
                  type="password"
                  autoComplete="off"
                  placeholder="gsk_..."
                  value={groqInput}
                  onChange={(e) => setGroqInput(e.target.value)}
                  aria-describedby="hint-groq"
                  className="min-h-[44px] w-full rounded-xl border bg-white px-4 text-[15px]"
                  style={{ borderColor: "var(--rule)" }}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="key-gemini" className="block text-[15px] font-semibold">Gemini key</label>
                <p id="hint-gemini" className="m-0 text-[13px]" style={{ color: "var(--muted)" }}>Free quota from Google</p>
                <input
                  id="key-gemini"
                  type="password"
                  autoComplete="off"
                  placeholder="AIzaSy..."
                  value={geminiInput}
                  onChange={(e) => setGeminiInput(e.target.value)}
                  aria-describedby="hint-gemini"
                  className="min-h-[44px] w-full rounded-xl border bg-white px-4 text-[15px]"
                  style={{ borderColor: "var(--rule)" }}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="key-openrouter" className="block text-[15px] font-semibold">OpenRouter key</label>
                <p id="hint-openrouter" className="m-0 text-[13px]" style={{ color: "var(--muted)" }}>Has free models</p>
                <input
                  id="key-openrouter"
                  type="password"
                  autoComplete="off"
                  placeholder="sk-or-v1-..."
                  value={openrouterInput}
                  onChange={(e) => setOpenrouterInput(e.target.value)}
                  aria-describedby="hint-openrouter"
                  className="min-h-[44px] w-full rounded-xl border bg-white px-4 text-[15px]"
                  style={{ borderColor: "var(--rule)" }}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="key-pinecone" className="block text-[15px] font-semibold">Pinecone key</label>
                <p id="hint-pinecone" className="m-0 text-[13px]" style={{ color: "var(--muted)" }}>For the coach&apos;s job search</p>
                <input
                  id="key-pinecone"
                  type="password"
                  autoComplete="off"
                  placeholder="pcsk_..."
                  value={pineconeInput}
                  onChange={(e) => setPineconeInput(e.target.value)}
                  aria-describedby="hint-pinecone"
                  className="min-h-[44px] w-full rounded-xl border bg-white px-4 text-[15px]"
                  style={{ borderColor: "var(--rule)" }}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="key-openai" className="block text-[15px] font-semibold">OpenAI key</label>
                
                <input
                  id="key-openai"
                  type="password"
                  autoComplete="off"
                  placeholder="sk-..."
                  value={openaiInput}
                  onChange={(e) => setOpenaiInput(e.target.value)}
                  
                  className="min-h-[44px] w-full rounded-xl border bg-white px-4 text-[15px]"
                  style={{ borderColor: "var(--rule)" }}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="key-anthropic" className="block text-[15px] font-semibold">Anthropic key</label>
                
                <input
                  id="key-anthropic"
                  type="password"
                  autoComplete="off"
                  placeholder="sk-ant-..."
                  value={anthropicInput}
                  onChange={(e) => setAnthropicInput(e.target.value)}
                  
                  className="min-h-[44px] w-full rounded-xl border bg-white px-4 text-[15px]"
                  style={{ borderColor: "var(--rule)" }}
                />
              </div>
            </div>
            <div className="flex justify-end pt-2">
              <button type="submit" className="btn-ink min-h-[44px]">Save keys</button>
            </div>
          </form>
        </section>

        <section aria-labelledby="status" className="space-y-4 rounded-[20px] border bg-white p-6 lg:col-span-4" style={{ borderColor: "var(--rule)" }}>
          <h2 id="status" className="m-0 text-[26px] font-extrabold leading-none">Services</h2>
          <ul className="m-0 list-none p-0 text-[15px]">
            {[
              { label: "Scoring API", ok: infraStatus.backend },
              { label: "Database", ok: infraStatus.mongodb },
              { label: "Pinecone", ok: infraStatus.pinecone },
              { label: "Groq", ok: infraStatus.groq },
              { label: "OpenRouter", ok: infraStatus.openrouter },
              { label: "Gemini", ok: geminiApiKey.length > 5 },
            ].map((x) => (
              <li key={x.label} className="flex items-center justify-between border-b py-2" style={{ borderColor: "var(--rule)" }}>
                <span>{x.label}</span>
                <span className="flex items-center gap-2" style={{ color: "var(--muted)" }}>
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: x.ok ? "var(--band-good)" : "var(--band-below)" }} />
                  {x.ok ? "Working" : "Not connected"}
                </span>
              </li>
            ))}
          </ul>
          <button type="button" onClick={handleRefreshDiagnostics} disabled={refreshing} className="btn-line min-h-[44px] w-full justify-center">
            {refreshing ? "Checking" : "Check again"}
          </button>
          <p className="m-0 text-[14px]" style={{ color: "var(--muted)" }}>
            Coach memory: {infraStatus.redis ? "kept in Redis" : "kept until the backend restarts"}.
          </p>
        </section>
      </div>
    </div>
  );
}
