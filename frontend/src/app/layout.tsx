import type { Metadata } from "next";
import { Big_Shoulders, Public_Sans } from "next/font/google";
import "lenis/dist/lenis.css";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import { ToastProvider } from "@/context/ToastContext";
import LayoutShell from "@/components/LayoutShell";

// Self-hosted by next/font: no request to Google at runtime and no font swap shifting the hero.
// Big Shoulders comes from Chicago's civic signage: the city's own lettering for headings and scores.
const display = Big_Shoulders({ subsets: ["latin"], weight: "variable", axes: ["opsz"], variable: "--font-big-shoulders" });
const sans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans" });

export const metadata: Metadata = {
  title: "Fletch: find the jobs you fit",
  description: "Fletch scans the job boards, scores each posting against your resume, and helps you tailor it for the ones worth applying to.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`h-full antialiased ${display.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `document.documentElement.classList.add("js");` }} />
      </head>
      <body className="min-h-full antialiased">
        <AppProvider>
          <ToastProvider>
            <LayoutShell>{children}</LayoutShell>
          </ToastProvider>
        </AppProvider>
      </body>
    </html>
  );
}
