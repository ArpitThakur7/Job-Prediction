"use client";

import React, { useState, useRef, useEffect } from "react";
import { useApp } from "@/context/AppContext";
import FormattedMarkdown from "@/components/FormattedMarkdown";

export default function CareerCoach() {
  const {
    chatHistory,
    addChatMessage,
    clearChat,
    infraStatus,
    apiBase,
    groqApiKey,
    openaiApiKey,
    anthropicApiKey,
    geminiApiKey,
    openrouterApiKey,
    pineconeApiKey,
    primaryProvider,
  } = useApp();

  const [inputMsg, setInputMsg] = useState<string>("");
  const [generating, setGenerating] = useState<boolean>(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const sampleQuestions = [
    { q: "How can I optimize my software engineer resume for ATS systems?", short: "Get my resume past ATS filters" },
    { q: "What are common system design interview questions for MERN and Node.js architectures?", short: "System design for MERN and Node.js" },
    { q: "How should I explain asynchronous programming, LINQ, and EF Core in a senior .NET interview?", short: "Explaining async, LINQ and EF Core" },
    { q: "What questions should I prepare for regarding Python FastAPI, async event loops, and LLM RAG pipelines?", short: "FastAPI and RAG interview prep" },
    { q: "How do Next.js Server Components, React 19, and TypeScript generics come up in technical screens?", short: "Next.js and TypeScript screens" },
  ];

  // Auto scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatHistory, generating]);

  const handleClearSession = async () => {
    clearChat();
    try {
      await fetch(`${apiBase}/chat/nextjs-client-session`, { method: "DELETE" });
    } catch (_) {}
  };

  const handleSendMessage = async (text: string) => {
    if (!text.trim() || generating) return;

    addChatMessage({ role: "user", content: text });
    setInputMsg("");
    setGenerating(true);

    if (infraStatus.backend) {
      try {
        const payload = {
          question: text,
          session_id: "nextjs-client-session",
          primary_provider: primaryProvider || "groq",
          groq_api_key: groqApiKey || null,
          openai_api_key: openaiApiKey || null,
          anthropic_api_key: anthropicApiKey || null,
          gemini_api_key: geminiApiKey || null,
          openrouter_api_key: openrouterApiKey || null,
          pinecone_api_key: pineconeApiKey || null,
        };

        const res = await fetch(`${apiBase}/chat/`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        if (res.status === 200) {
          const body = await res.json();
          const data = body.data || {};
          const answer = data.answer || "";
          const sources = data.sources || [];
          const providerUsed = data.provider_used || "RAG Intelligence Engine";
          addChatMessage({ role: "bot", content: answer, sources, provider_used: providerUsed });
        } else {
          addChatMessage({
            role: "bot",
            content: `Notice (${res.status}): Utilizing Local RAG Intelligence Matrix:`,
            provider_used: "Local RAG Engine",
          });
        }
      } catch (err) {
        addChatMessage({
          role: "bot",
          content: "Local Response Matrix Active. Ensure backend API is online.",
          provider_used: "Local RAG Engine",
        });
      } finally {
        setGenerating(false);
      }
    } else {
      setTimeout(() => {
        addChatMessage({
          role: "bot",
          content: "The coach needs the backend. Start it with run.bat, then ask again.",
          provider_used: "Not connected",
        });
        setGenerating(false);
      }, 700);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleSendMessage(inputMsg);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="m-0 max-w-xl" style={{ color: "var(--muted)" }}>
          Ask about roles, skill gaps or interviews. It remembers the conversation until you clear it. Uses your AI key from Settings.
        </p>
      </header>

      <section aria-label="Chat" className="flex h-[560px] flex-col overflow-hidden rounded-[20px] border bg-white" style={{ borderColor: "var(--rule)" }}>
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6" style={{ borderColor: "var(--rule)" }}>
          <p className="m-0 text-[14px]" style={{ color: "var(--muted)" }}>
            Answering with <b className="font-semibold" style={{ color: "var(--ink)" }}>{primaryProvider}</b>, others if it fails
          </p>
          <button type="button" onClick={handleClearSession} className="btn-line min-h-[44px] !py-2 text-[14px]">
            Clear conversation
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite">
          {chatHistory.length === 0 ? (
            <div className="mx-auto flex h-full max-w-md flex-col justify-center gap-4">
              <h2 className="m-0 text-[26px] font-extrabold">Start with a question</h2>
              <ul className="m-0 grid list-none gap-2 p-0">
                {sampleQuestions.map((q, idx) => (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => handleSendMessage(q.q)}
                      className="min-h-[44px] w-full rounded-xl border px-4 py-3 text-left text-[15px] transition-colors hover:border-[var(--ink)]"
                      style={{ borderColor: "var(--rule)" }}
                    >
                      {q.short}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <>
              {chatHistory.map((msg, index) => {
                const isBot = msg.role === "bot";
                return (
                  <div key={index} className={`flex ${isBot ? "justify-start" : "justify-end"}`}>
                    <div
                      className="max-w-[92%] rounded-2xl p-4 text-[15px] leading-relaxed sm:max-w-[80%]"
                      style={isBot ? { background: "var(--page)" } : { background: "var(--ink)", color: "#fff" }}
                    >
                      {isBot && msg.provider_used && (
                        <p className="m-0 mb-1 text-[13px]" style={{ color: "var(--muted)" }}>{msg.provider_used}</p>
                      )}
                      <FormattedMarkdown content={msg.content} isDark={!isBot} />
                      {isBot && msg.sources && msg.sources.length > 0 && (
                        <p className="m-0 mt-3 border-t pt-2 text-[13px]" style={{ borderColor: "var(--rule)", color: "var(--muted)" }}>
                          From: {msg.sources.map((s, i) => s.company || s.title || `source ${i + 1}`).join(", ")}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
              {generating && (
                <p role="status" className="m-0 text-[14px]" style={{ color: "var(--muted)" }}>Writing an answer</p>
              )}
              <div ref={scrollRef} />
            </>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex shrink-0 gap-2 border-t p-3 sm:px-6" style={{ borderColor: "var(--rule)" }}>
          <label htmlFor="coach-input" className="sr-only">Your question</label>
          <input
            id="coach-input"
            type="text"
            placeholder="Ask the coach"
            value={inputMsg}
            onChange={(e) => setInputMsg(e.target.value)}
            disabled={generating}
            className="min-h-[44px] flex-1 rounded-xl border bg-white px-4 text-[15px]"
            style={{ borderColor: "var(--rule)" }}
          />
          <button type="submit" disabled={generating || !inputMsg.trim()} className="btn-ink min-h-[44px] disabled:opacity-50">
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
