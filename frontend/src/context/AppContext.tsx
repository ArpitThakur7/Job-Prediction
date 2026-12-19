"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

export interface InfraStatus {
  backend: boolean;
  mongodb: boolean;
  redis: boolean;
  groq: boolean;
  gemini: boolean;
  openai: boolean;
  anthropic: boolean;
  openrouter: boolean;
}

interface AppContextType {
  token: string | null;
  /** True once the saved sign-in has been read from localStorage (avoids showing the landing page to signed-in users for a frame). */
  authReady: boolean;
  user: any | null;
  resumeId: string | null;
  resumeData: any | null;
  matchResults: any[] | null;
  groqApiKey: string;
  openaiApiKey: string;
  anthropicApiKey: string;
  geminiApiKey: string;
  openrouterApiKey: string;
  primaryProvider: string;
  infraStatus: InfraStatus;
  login: (token: string, user: any) => void;
  logout: () => void;
  setResume: (id: string, data: any) => void;
  setMatchResults: (results: any[]) => void;
  setGroqApiKey: (key: string) => void;
  setOpenaiApiKey: (key: string) => void;
  setAnthropicApiKey: (key: string) => void;
  setGeminiApiKey: (key: string) => void;
  setOpenrouterApiKey: (key: string) => void;
  setPrimaryProvider: (provider: string) => void;
  refreshDiagnostics: () => Promise<void>;
  apiBase: string;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

  const [token, setTokenState] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUserState] = useState<any | null>(null);
  const [resumeId, setResumeIdState] = useState<string | null>(null);
  const [resumeData, setResumeDataState] = useState<any | null>(null);
  const [matchResults, setMatchResultsState] = useState<any[] | null>(null);
  const [groqApiKey, setGroqApiState] = useState<string>("");
  const [openaiApiKey, setOpenaiApiState] = useState<string>("");
  const [anthropicApiKey, setAnthropicApiState] = useState<string>("");
  const [geminiApiKey, setGeminiApiState] = useState<string>("");
  const [openrouterApiKey, setOpenrouterApiState] = useState<string>("");
  const [primaryProvider, setPrimaryProviderState] = useState<string>("groq");
  const [infraStatus, setInfraStatus] = useState<InfraStatus>({
    backend: false,
    mongodb: false,
    redis: false,
    groq: false,
    gemini: false,
    openai: false,
    anthropic: false,
    openrouter: false,
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      setTokenState(localStorage.getItem("token"));
      try {
        const u = localStorage.getItem("user");
        if (u) setUserState(JSON.parse(u));
        const rData = localStorage.getItem("resumeData");
        if (rData) setResumeDataState(JSON.parse(rData));
      } catch (_) {}
      setResumeIdState(localStorage.getItem("resumeId"));
      setGroqApiState(localStorage.getItem("groqApiKey") || "");
      setOpenaiApiState(localStorage.getItem("openaiApiKey") || "");
      setAnthropicApiState(localStorage.getItem("anthropicApiKey") || "");
      setGeminiApiState(localStorage.getItem("geminiApiKey") || "");
      setOpenrouterApiState(localStorage.getItem("openrouterApiKey") || "");
      setPrimaryProviderState(localStorage.getItem("primaryProvider") || "groq");
      // Left over from the removed career coach: don't keep an unused key or old chats in the browser.
      localStorage.removeItem("pineconeApiKey");
      localStorage.removeItem("chatHistory");
      setAuthReady(true);
    }
    
    refreshDiagnostics();
    const interval = setInterval(() => {
      refreshDiagnostics();
    }, 8000);
    return () => clearInterval(interval);
  }, []);


  const login = (t: string, u: any) => {
    setTokenState(t);
    setUserState(u);
    localStorage.setItem("token", t);
    localStorage.setItem("user", JSON.stringify(u));
  };

  const logout = () => {
    setTokenState(null);
    setUserState(null);
    setResumeIdState(null);
    setResumeDataState(null);
    setMatchResultsState(null);
    localStorage.clear();
  };

  const setResume = (id: string, data: any) => {
    setResumeIdState(id);
    setResumeDataState(data);
    localStorage.setItem("resumeId", id);
    localStorage.setItem("resumeData", JSON.stringify(data));
  };

  const setMatchResults = (results: any[]) => {
    setMatchResultsState(results);
  };

  const setGroqApiKey = (key: string) => {
    setGroqApiState(key);
    localStorage.setItem("groqApiKey", key);
  };

  const setOpenaiApiKey = (key: string) => {
    setOpenaiApiState(key);
    localStorage.setItem("openaiApiKey", key);
  };

  const setAnthropicApiKey = (key: string) => {
    setAnthropicApiState(key);
    localStorage.setItem("anthropicApiKey", key);
  };

  const setGeminiApiKey = (key: string) => {
    setGeminiApiState(key);
    localStorage.setItem("geminiApiKey", key);
  };

  const setOpenrouterApiKey = (key: string) => {
    setOpenrouterApiState(key);
    localStorage.setItem("openrouterApiKey", key);
  };

  const setPrimaryProvider = (provider: string) => {
    setPrimaryProviderState(provider);
    localStorage.setItem("primaryProvider", provider);
  };

  const refreshDiagnostics = async () => {
    let backendOnline = false;
    let mongodbOnline = false;
    let redisOnline = false;
    let groqOnline = false;
    let geminiOnline = false;
    let openaiOnline = false;
    let anthropicOnline = false;
    let openrouterOnline = false;

    try {
      const res = await fetch(`${apiBase}/health`, { signal: AbortSignal.timeout(3000) });
      if (res.status === 200) {
        backendOnline = true;
        const body = await res.json();
        const services = body?.data?.services || {};
        const providers = body?.data?.providers || {};
        
        mongodbOnline = !!services.mongodb;
        redisOnline = !!services.redis;
        groqOnline = !!services.groq || !!providers.groq;
        geminiOnline = !!providers.gemini;
        openaiOnline = !!providers.openai;
        anthropicOnline = !!providers.anthropic;
        openrouterOnline = !!providers.openrouter;
      }
    } catch (_) {}

    // Fallback detection from client-entered keys if user explicitly supplied any
    if (groqApiKey && groqApiKey.trim().length > 10) groqOnline = true;
    if (geminiApiKey && geminiApiKey.trim().length > 10) geminiOnline = true;
    if (openaiApiKey && openaiApiKey.trim().length > 10) openaiOnline = true;
    if (anthropicApiKey && anthropicApiKey.trim().length > 10) anthropicOnline = true;
    if (openrouterApiKey && openrouterApiKey.trim().length > 10) openrouterOnline = true;

    setInfraStatus({
      backend: backendOnline,
      mongodb: mongodbOnline,
      redis: redisOnline,
      groq: groqOnline,
      gemini: geminiOnline,
      openai: openaiOnline,
      anthropic: anthropicOnline,
      openrouter: openrouterOnline,
    });
  };

  return (
    <AppContext.Provider
      value={{
        token,
        authReady,
        user,
        resumeId,
        resumeData,
        matchResults,
        groqApiKey,
        openaiApiKey,
        anthropicApiKey,
        geminiApiKey,
        openrouterApiKey,
        primaryProvider,
        infraStatus,
        login,
        logout,
        setResume,
        setMatchResults,
        setGroqApiKey,
        setOpenaiApiKey,
        setAnthropicApiKey,
        setGeminiApiKey,
        setOpenrouterApiKey,
        setPrimaryProvider,
        refreshDiagnostics,
        apiBase,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};
