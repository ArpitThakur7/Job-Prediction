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

export type ThemeType = "paper" | "ink";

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

// Hex values on purpose: pages append alpha to them (`${primary}18`).
export const themePresets: Record<ThemeType, ThemeColors> = {
  paper: {
    primary: "#B83A17",
    secondary: "#191713",
    accent: "#9E3213",
    bgDark: "#EFEAE0",
    glow: "rgba(184, 58, 23, 0.18)",
    badgeBg: "rgba(184, 58, 23, 0.08)",
    badgeBorder: "rgba(184, 58, 23, 0.3)",
    badgeText: "#9E3213",
    isDark: false,
    bgGradient: "#EFEAE0",
    panelBg: "#F7F3EB",
    panelBorder: "rgba(25, 23, 19, 0.14)",
    sidebarBg: "#F7F3EB",
    headerBg: "#EFEAE0",
    textColor: "#191713",
    textMuted: "#6A6358",
  },
  ink: {
    primary: "#F0643C",
    secondary: "#ECE6DA",
    accent: "#D9461E",
    bgDark: "#13120F",
    glow: "rgba(240, 100, 60, 0.2)",
    badgeBg: "rgba(240, 100, 60, 0.12)",
    badgeBorder: "rgba(240, 100, 60, 0.35)",
    badgeText: "#F0643C",
    isDark: true,
    bgGradient: "#13120F",
    panelBg: "#1C1A16",
    panelBorder: "rgba(236, 230, 218, 0.13)",
    sidebarBg: "#1C1A16",
    headerBg: "#13120F",
    textColor: "#ECE6DA",
    textMuted: "#9A9384",
  },
};

interface AppContextType {
  token: string | null;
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
  theme: ThemeType;
  setTheme: (t: ThemeType) => void;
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
  const [theme, setThemeState] = useState<ThemeType>("paper");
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
      setThemeState(localStorage.getItem("theme") === "ink" ? "ink" : "paper");
      try {
        const h = localStorage.getItem("chatHistory");
        if (h) setChatHistoryState(JSON.parse(h));
      } catch (_) {}
    }
    
    refreshDiagnostics();
    const interval = setInterval(() => {
      refreshDiagnostics();
    }, 8000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const colors = themePresets[theme] || themePresets.paper;
    const root = document.documentElement;

    root.setAttribute("data-theme", theme);
    if (colors.isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }

    root.style.setProperty("--color-indigo", colors.primary);
    root.style.setProperty("--color-indigo-primary", colors.primary);
    root.style.setProperty("--color-teal", colors.secondary);
    root.style.setProperty("--color-teal-secondary", colors.secondary);
    root.style.setProperty("--color-coral-accent", colors.accent);
    root.style.setProperty("--glow-color", colors.glow);

    root.style.setProperty("--theme-primary", colors.primary);
    root.style.setProperty("--theme-secondary", colors.secondary);
    root.style.setProperty("--theme-accent", colors.accent);
    root.style.setProperty("--theme-bg", colors.bgDark);
    root.style.setProperty("--theme-bg-gradient", colors.bgGradient || colors.bgDark);
    root.style.setProperty("--theme-glow", colors.glow);
    root.style.setProperty("--theme-badge-bg", colors.badgeBg);
    root.style.setProperty("--theme-badge-border", colors.badgeBorder);
    root.style.setProperty("--theme-badge-text", colors.badgeText);
    root.style.setProperty("--theme-panel-bg", colors.panelBg || "rgba(255, 255, 255, 0.8)");
    root.style.setProperty("--theme-panel-border", colors.panelBorder || "rgba(224, 231, 255, 0.85)");
    root.style.setProperty("--theme-sidebar-bg", colors.sidebarBg || "rgba(255, 255, 255, 0.88)");
    root.style.setProperty("--theme-header-bg", colors.headerBg || "rgba(255, 255, 255, 0.78)");
    root.style.setProperty("--theme-text", colors.textColor || "#0F172A");
    root.style.setProperty("--theme-text-muted", colors.textMuted || "#64748B");
    root.style.setProperty("--background", colors.bgDark);
    root.style.setProperty("--foreground", colors.textColor || "#0F172A");

    document.body.style.background = colors.bgGradient || colors.bgDark;
    document.body.style.color = colors.textColor || "#0F172A";
  }, [theme]);

  const setTheme = (t: ThemeType) => {
    setThemeState(t);
    localStorage.setItem("theme", t);
  };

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
        theme,
        setTheme,
        currentThemeColors: themePresets[theme] || themePresets.paper,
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
