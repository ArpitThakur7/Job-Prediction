"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

export interface Message {
  role: "user" | "bot";
  content: string;
  sources?: any[];
  provider_used?: string;
}

export interface InfraStatus {
  backend: boolean;
  mongodb: boolean;
  redis: boolean;
  pinecone: boolean;
  groq: boolean;
  gemini: boolean;
  openai: boolean;
  anthropic: boolean;
  openrouter: boolean;
}

export interface ThemeColors {
  primary: string;
  secondary: string;
  accent: string;
  bgDark: string;
  glow: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  isDark?: boolean;
  bgGradient?: string;
  panelBg?: string;
  panelBorder?: string;
  sidebarBg?: string;
  headerBg?: string;
  textColor?: string;
  textMuted?: string;
}

// The one city palette. Hex on purpose: pages append alpha to these (`${primary}18`).
export const cityColors: ThemeColors = {
  primary: "#2F5BE0",
  secondary: "#13263A",
  accent: "#2F5BE0",
  bgDark: "#E9F1F7",
  glow: "rgba(47, 91, 224, 0.16)",
  badgeBg: "rgba(76, 125, 255, 0.12)",
  badgeBorder: "rgba(47, 91, 224, 0.35)",
  badgeText: "#2F5BE0",
  isDark: false,
  bgGradient: "#E9F1F7",
  panelBg: "#FFFFFF",
  panelBorder: "#C9D6E2",
  sidebarBg: "#FFFFFF",
  headerBg: "#E9F1F7",
  textColor: "#13263A",
  textMuted: "#46607A",
};

interface AppContextType {
  token: string | null;
  /** True once the saved sign-in has been read from localStorage (avoids showing the landing page to signed-in users for a frame). */
  authReady: boolean;
  user: any | null;
  resumeId: string | null;
  resumeData: any | null;
  matchResults: any[] | null;
  groqApiKey: string;
  pineconeApiKey: string;
  openaiApiKey: string;
  anthropicApiKey: string;
  geminiApiKey: string;
  openrouterApiKey: string;
  primaryProvider: string;
  chatHistory: Message[];
  infraStatus: InfraStatus;
  currentThemeColors: ThemeColors;
  login: (token: string, user: any) => void;
  logout: () => void;
  setResume: (id: string, data: any) => void;
  setMatchResults: (results: any[]) => void;
  setGroqApiKey: (key: string) => void;
  setPineconeApiKey: (key: string) => void;
  setOpenaiApiKey: (key: string) => void;
  setAnthropicApiKey: (key: string) => void;
  setGeminiApiKey: (key: string) => void;
  setOpenrouterApiKey: (key: string) => void;
  setPrimaryProvider: (provider: string) => void;
  addChatMessage: (msg: Message) => void;
  clearChat: () => void;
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
  const [pineconeApiKey, setPineconeApiState] = useState<string>("");
  const [openaiApiKey, setOpenaiApiState] = useState<string>("");
  const [anthropicApiKey, setAnthropicApiState] = useState<string>("");
  const [geminiApiKey, setGeminiApiState] = useState<string>("");
  const [openrouterApiKey, setOpenrouterApiState] = useState<string>("");
  const [primaryProvider, setPrimaryProviderState] = useState<string>("groq");
  const [chatHistory, setChatHistoryState] = useState<Message[]>([]);
  const [infraStatus, setInfraStatus] = useState<InfraStatus>({
    backend: false,
    mongodb: false,
    redis: false,
    pinecone: false,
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
      setPineconeApiState(localStorage.getItem("pineconeApiKey") || "");
      setOpenaiApiState(localStorage.getItem("openaiApiKey") || "");
      setAnthropicApiState(localStorage.getItem("anthropicApiKey") || "");
      setGeminiApiState(localStorage.getItem("geminiApiKey") || "");
      setOpenrouterApiState(localStorage.getItem("openrouterApiKey") || "");
      setPrimaryProviderState(localStorage.getItem("primaryProvider") || "groq");
      try {
        const h = localStorage.getItem("chatHistory");
        if (h) setChatHistoryState(JSON.parse(h));
      } catch (_) {}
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
    setChatHistoryState([]);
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

  const setPineconeApiKey = (key: string) => {
    setPineconeApiState(key);
    localStorage.setItem("pineconeApiKey", key);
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

  const addChatMessage = (msg: Message) => {
    setChatHistoryState((prev) => {
      const updated = [...prev, msg];
      localStorage.setItem("chatHistory", JSON.stringify(updated));
      return updated;
    });
  };

  const clearChat = () => {
    setChatHistoryState([]);
    localStorage.removeItem("chatHistory");
  };

  const refreshDiagnostics = async () => {
    let backendOnline = false;
    let mongodbOnline = false;
    let redisOnline = false;
    let pineconeOnline = false;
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
        pineconeOnline = !!services.pinecone || !!providers.pinecone;
        groqOnline = !!services.groq || !!providers.groq;
        geminiOnline = !!providers.gemini;
        openaiOnline = !!providers.openai;
        anthropicOnline = !!providers.anthropic;
        openrouterOnline = !!providers.openrouter;
      }
    } catch (_) {}

    // Fallback detection from client-entered keys if user explicitly supplied any
    if (pineconeApiKey && pineconeApiKey.trim().length > 10) pineconeOnline = true;
    if (groqApiKey && groqApiKey.trim().length > 10) groqOnline = true;
    if (geminiApiKey && geminiApiKey.trim().length > 10) geminiOnline = true;
    if (openaiApiKey && openaiApiKey.trim().length > 10) openaiOnline = true;
    if (anthropicApiKey && anthropicApiKey.trim().length > 10) anthropicOnline = true;
    if (openrouterApiKey && openrouterApiKey.trim().length > 10) openrouterOnline = true;

    setInfraStatus({
      backend: backendOnline,
      mongodb: mongodbOnline,
      redis: redisOnline,
      pinecone: pineconeOnline,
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
        pineconeApiKey,
        openaiApiKey,
        anthropicApiKey,
        geminiApiKey,
        openrouterApiKey,
        primaryProvider,
        chatHistory,
        infraStatus,
        currentThemeColors: cityColors,
        login,
        logout,
        setResume,
        setMatchResults,
        setGroqApiKey,
        setPineconeApiKey,
        setOpenaiApiKey,
        setAnthropicApiKey,
        setGeminiApiKey,
        setOpenrouterApiKey,
        setPrimaryProvider,
        addChatMessage,
        clearChat,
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
