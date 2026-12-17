"use client";

import { useApp } from "@/context/AppContext";
import Landing from "./_home/Landing";
import Dashboard from "./_home/Dashboard";

// Signed out: the city landing page. Signed in: your dashboard (LayoutShell adds the sidebar).
export default function Home() {
  const { token, authReady } = useApp();
  if (!authReady) return null;
  return token ? <Dashboard /> : <Landing />;
}
