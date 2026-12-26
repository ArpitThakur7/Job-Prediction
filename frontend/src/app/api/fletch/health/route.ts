import { NextResponse } from "next/server";

const FLETCH_API_URL = process.env.FLETCH_API_URL || process.env.NEXT_PUBLIC_FLETCH_API || "http://127.0.0.1:4173";

export async function GET() {
  try {
    const res = await fetch(`${FLETCH_API_URL}/api/health`, {
      signal: AbortSignal.timeout(1500),
    });
    if (res.ok) {
      const data = await res.json();
      return NextResponse.json({ ...data, status: "online", proxy: true });
    }
  } catch {
    // Engine offline
  }

  return NextResponse.json({
    status: "offline",
    engine: "fletch-core",
    port: 4173,
    degradedMode: true,
    message: "Engine offline. Local pipeline cache active.",
  });
}
