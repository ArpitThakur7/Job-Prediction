"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Briefcase,
  FileSearch,
  FileText,
  Home,
  LayoutList,
  LogOut,
  Menu,
  ScanSearch,
  Settings,
  Target,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import ThemeSwitcher from "@/components/3d/ThemeSwitcher";

type NavItem = { name: string; href: string; icon: LucideIcon; desc?: string };

const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Find work",
    items: [
      { name: "Home", href: "/", icon: Home },
      { name: "Job feed", href: "/jobs", icon: Briefcase },
      { name: "Tracker", href: "/applications", icon: LayoutList },
    ],
  },
  {
    label: "Job Hunt",
    items: [{ name: "Job Hunt", href: "/job-hunt", icon: Target, desc: "CV, shortlist and applications Claude runs for you" }],
  },
  {
    label: "Your resume",
    items: [
      { name: "Resume studio", href: "/resume", icon: FileText, desc: "Edit and export your resume" },
      { name: "Resume check", href: "/analyzer", icon: ScanSearch, desc: "Find skill gaps against real jobs" },
      { name: "Job post reader", href: "/parser", icon: FileSearch, desc: "Pull requirements out of a posting" },
    ],
  },
  {
    label: "Help",
    items: [{ name: "Career coach", href: "/coach", icon: Bot, desc: "Ask about interviews and resumes" }],
  },
];

const footerNav: NavItem[] = [
  { name: "Account", href: "/account", icon: UserRound, desc: "Profile and sign-in" },
  { name: "Settings", href: "/settings", icon: Settings, desc: "Keys, engine and services" },
];

const mobilePrimary: NavItem[] = [
  { name: "Home", href: "/", icon: Home },
  { name: "Jobs", href: "/jobs", icon: Briefcase },
  { name: "Tracker", href: "/applications", icon: LayoutList },
  { name: "Resume", href: "/resume", icon: FileText },
];

const mobileMore: NavItem[] = [...navGroups[1].items, ...navGroups[2].items.slice(1), ...navGroups[3].items, ...footerNav];

const pageTitles: Record<string, string> = {
  "/jobs": "Job feed",
  "/job-board": "Job feed",
  "/applications": "Application tracker",
  "/job-hunt": "Job Hunt",
  "/resume": "Resume studio",
  "/analyzer": "Resume check",
  "/parser": "Job post reader",
  "/coach": "Career coach",
  "/account": "Account",
  "/settings": "Settings",
  "/settings/salvo": "Salvo engine settings",
};

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

export const LayoutShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const { infraStatus, user, logout, currentThemeColors } = useApp();
  const [moreOpen, setMoreOpen] = useState(false);

  const title = pathname.startsWith("/jobs/") ? "Job details" : pageTitles[pathname];
  const moreActive = mobileMore.some((i) => isActive(pathname, i.href));

  return (
    <div className="relative flex min-h-screen overflow-x-clip" style={{ color: "var(--theme-text, #0F172A)" }}>
      {/* Desktop sidebar */}
      <aside className="hidden min-[821px]:flex sticky top-0 h-screen w-[232px] shrink-0 z-20 border-r" style={{ borderColor: "var(--line)" }}>
        <div className="flex flex-col w-full px-4 py-5">
          <Link href="/" className="flex items-center gap-2.5 px-2 pb-7">
            <FletchMark />
            <span className="font-display text-[24px] font-semibold leading-none italic">Fletch</span>
          </Link>

          <nav className="flex-1 overflow-y-auto space-y-5 pr-1" aria-label="Main">
            {navGroups.map((group) => (
              <div key={group.label}>
                <p className="font-mono-label px-3 mb-2" style={{ color: "var(--theme-text-muted)" }}>
                  {group.label}
                </p>
                <ul className="space-y-0.5">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <SideLink item={item} active={isActive(pathname, item.href)} color={currentThemeColors.primary} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <div className="pt-3 mt-3 space-y-0.5 border-t" style={{ borderColor: "var(--glass-line)" }}>
            {footerNav.map((item) => (
              <SideLink key={item.href} item={item} active={isActive(pathname, item.href)} color={currentThemeColors.primary} />
            ))}
            <div className="flex items-center justify-between gap-2 px-2 pt-3">
              <ServiceStatus status={infraStatus} />
              {user && (
                <button
                  onClick={() => logout()}
                  className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Main column */}
      {/* No z-index here: page overlays (drawers, sheets) must be able to cover the sidebar. */}
      <div className="relative flex-1 flex flex-col min-w-0 pb-24 min-[821px]:pb-8">
        <header className="flex items-center justify-between gap-3 px-4 sm:px-6 min-[821px]:px-8 pt-4 pb-2 min-[821px]:pt-6">
          <div className="flex items-center gap-2 min-w-0">
            <Link href="/" className="min-[821px]:hidden flex items-center gap-2 mr-1" aria-label="Fletch home">
              <FletchMark />
            </Link>
            {title && <h1 className="font-display text-2xl sm:text-3xl font-medium truncate">{title}</h1>}
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <ThemeSwitcher />
            </div>
            <div className="min-[821px]:hidden">
              <ServiceStatus status={infraStatus} compact />
            </div>
            <Link
              href="/account"
              className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full text-sm font-semibold border"
              style={{ borderColor: "var(--line)" }}
            >
              <span
                className="w-7 h-7 rounded-full grid place-items-center text-xs font-bold"
                style={{ background: "var(--ink)", color: "var(--paper)" }}
              >
                {user?.full_name?.charAt(0).toUpperCase() || <UserRound size={14} />}
              </span>
              <span className="hidden sm:inline">{user ? user.full_name?.split(" ")[0] : "Sign in"}</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 px-3 sm:px-6 min-[821px]:px-8 pt-2 pb-6 fade-in">{children}</main>
      </div>

      {/* Mobile bottom bar */}
      <nav
        className="glass-strong fixed bottom-3 left-3 right-3 z-40 flex justify-around items-center min-[821px]:hidden"
        style={{ paddingBottom: "max(6px, env(safe-area-inset-bottom))", paddingTop: 6 }}
        aria-label="Main"
      >
        {mobilePrimary.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold min-w-[56px]"
              style={{ color: active ? currentThemeColors.primary : "var(--theme-text-muted)" }}
              aria-current={active ? "page" : undefined}
            >
              <Icon size={20} strokeWidth={active ? 2.4 : 1.8} />
              {item.name}
            </Link>
          );
        })}
        <button
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold min-w-[56px]"
          style={{ color: moreActive ? currentThemeColors.primary : "var(--theme-text-muted)" }}
          aria-expanded={moreOpen}
        >
          <Menu size={20} />
          More
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 min-[821px]:hidden flex flex-col justify-end bg-black/30 backdrop-blur-sm" onClick={() => setMoreOpen(false)}>
          <div
            className="glass-strong rounded-t-[28px] p-5 pb-10 space-y-4"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="More pages"
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-lg font-bold">More</span>
              <button onClick={() => setMoreOpen(false)} className="p-2 rounded-full hover:bg-black/5" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {mobileMore.map((item) => {
                const Icon = item.icon;
                const active = isActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className="glass rounded-2xl p-3 flex flex-col gap-1"
                    style={active ? { borderColor: currentThemeColors.primary } : undefined}
                  >
                    <span className="flex items-center gap-2 font-semibold text-sm">
                      <Icon size={16} style={{ color: currentThemeColors.primary }} />
                      {item.name}
                    </span>
                    {item.desc && <span className="text-xs" style={{ color: "var(--theme-text-muted)" }}>{item.desc}</span>}
                  </Link>
                );
              })}
            </div>
            <ThemeSwitcher />
          </div>
        </div>
      )}
    </div>
  );
};

function SideLink({ item, active, color }: { item: NavItem; active: boolean; color: string }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className="relative flex items-center gap-3 px-3 py-2 rounded-[6px] text-[15px] font-medium transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
      style={active ? { color: "var(--theme-text)", fontWeight: 650 } : { color: "var(--theme-text-muted)" }}
    >
      {active && <span aria-hidden className="absolute -left-4 top-1/2 -translate-y-1/2 w-[3px] h-5" style={{ background: color }} />}
      <Icon size={17} strokeWidth={active ? 2.2 : 1.7} />
      {item.name}
    </Link>
  );
}

type Infra = { backend: boolean; mongodb: boolean; pinecone: boolean; groq: boolean };

function ServiceStatus({ status, compact = false }: { status: Infra; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const services: [string, boolean][] = [
    ["Prediction API", status.backend],
    ["Database", status.mongodb],
    ["Vector search", status.pinecone],
    ["AI writer", status.groq],
  ];
  const up = services.filter(([, ok]) => ok).length;
  const allUp = up === services.length;
  const color = allUp ? "var(--fit-high)" : up === 0 ? "#E5484D" : "var(--fit-mid)";

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2 rounded-full text-xs font-medium ${compact ? "glass p-2.5" : "px-2 py-1.5 hover:bg-black/5 dark:hover:bg-white/10"}`}
        aria-expanded={open}
        aria-label={`${up} of ${services.length} services running`}
      >
        <span className="w-2 h-2 rounded-full" style={{ background: color, boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 25%, transparent)` }} />
        {!compact && (allUp ? "All services on" : `${up} of ${services.length} services on`)}
      </button>
      {open && (
        <div className={`glass-strong absolute z-50 w-56 rounded-2xl p-3 space-y-2 text-sm ${compact ? "right-0 top-12" : "left-0 bottom-10"}`}>
          {services.map(([name, ok]) => (
            <div key={name} className="flex items-center justify-between">
              <span>{name}</span>
              <span className="text-xs font-semibold" style={{ color: ok ? "var(--fit-high)" : "#E5484D" }}>
                {ok ? "Running" : "Offline"}
              </span>
            </div>
          ))}
          {!allUp && (
            <Link href="/settings" className="block pt-2 text-xs font-semibold" style={{ color: "var(--theme-primary)" }}>
              Open settings to fix
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

/** An arrow in flight: shaft, head, and the fletching that gives the app its name. */
function FletchMark() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="6" fill="var(--ink)" />
      <path d="M8 24 24 8" stroke="var(--paper)" strokeWidth="2" strokeLinecap="round" />
      <path d="M18.5 8H24v5.5" stroke="var(--paper)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M8 24v-5l3 2M8 24h5l-2-3" stroke="var(--signal)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

export default LayoutShell;
