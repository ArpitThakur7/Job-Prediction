"use client";

import Link from "next/link";
import React, { useState, useEffect } from "react";
import { useApp } from "@/context/AppContext";

export default function Account() {
  const { user, login, logout, apiBase } = useApp();

  const [authTab, setAuthTab] = useState<"login" | "register" | "reset">("login");

  // Login Form States
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Register Form States
  const [regFullName, setRegFullName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regRole, setRegRole] = useState<"job_seeker" | "recruiter">("job_seeker");

  // Reset Password Form States
  const [resetEmail, setResetEmail] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetCurrent, setResetCurrent] = useState("");

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const formatErrorMessage = (detail: any, fallback: string): string => {
    if (!detail) return fallback;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      return detail.map((d: any) => (typeof d === "string" ? d : d.msg || d.detail || JSON.stringify(d))).join("; ");
    }
    if (typeof detail === "object") {
      return detail.msg || detail.detail || JSON.stringify(detail);
    }
    return String(detail);
  };

  // Pre-fill saved email from local storage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedEmail = localStorage.getItem("remember_email");
      if (savedEmail) {
        setLoginEmail(savedEmail);
        setRegEmail(savedEmail);
        setResetEmail(savedEmail);
      }
    }
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      let res = await fetch(`${apiBase}/auth/login-json`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });

      if (res.status === 404) {
        res = await fetch(`${apiBase}/login-json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: loginEmail, password: loginPassword }),
        });
      }

      if (res.ok) {
        const data = await res.json();
        const access_token = data.access_token;
        const userObj = data.user || {
          id: "u_" + Date.now(),
          email: loginEmail,
          full_name: loginEmail.split("@")[0],
          role: "job_seeker",
        };
        
        login(access_token, userObj);
        if (typeof window !== "undefined") {
          localStorage.setItem("remember_email", loginEmail);
        }
        setSuccessMsg("Successfully authenticated! Welcome back.");
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorMsg(formatErrorMessage(errData.detail, "Authentication failed. Check email & password."));
      }
    } catch (err) {
      setErrorMsg("Network connection error. Ensure FastAPI server is active.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      let res = await fetch(`${apiBase}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: regEmail,
          password: regPassword,
          full_name: regFullName,
          role: regRole,
        }),
      });

      if (res.status === 404) {
        res = await fetch(`${apiBase}/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: regEmail,
            password: regPassword,
            full_name: regFullName,
            role: regRole,
          }),
        });
      }

      if (res.ok) {
        const regUser = await res.json();
        login("registered_access_token", regUser);
        if (typeof window !== "undefined") {
          localStorage.setItem("remember_email", regEmail);
        }
        setSuccessMsg("Account created successfully! Session initiated.");
      } else {
        const errData = await res.json().catch(() => ({}));
        const msg = formatErrorMessage(errData.detail, "Registration failed. Try a different email.");
        setErrorMsg(msg);
      }
    } catch (err) {
      setErrorMsg("Network connection error. Ensure FastAPI server is active.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      const res = await fetch(`${apiBase}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: resetEmail,
          current_password: resetCurrent,
          new_password: resetPassword,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const access_token = data.access_token;
        const userObj = data.user || {
          id: "u_" + Date.now(),
          email: resetEmail,
          full_name: resetEmail.split("@")[0],
          role: "job_seeker",
        };
        login(access_token, userObj);
        if (typeof window !== "undefined") {
          localStorage.setItem("remember_email", resetEmail);
        }
        setResetCurrent("");
        setSuccessMsg("Password changed. Signed in as " + resetEmail);
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorMsg(formatErrorMessage(errData.detail, "Password reset failed."));
      }
    } catch (err) {
      setErrorMsg("Network connection error. Ensure FastAPI server is active.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      
      {/* If Not Logged In -> Show Interactive Authentication Modal Form */}
      {!user ? (
        <div className="max-w-xl mx-auto w-full">
          <div className="p-6 sm:p-8 space-y-6 bg-white rounded-[20px] border border-[var(--rule)]">
            
            <div className="text-center space-y-2">
              <h2 className="m-0 font-display text-[36px] font-black leading-none">
                {authTab === "login"
                  ? "Sign in to Fletch"
                  : authTab === "register"
                  ? "Create your account"
                  : "Change your password"}
              </h2>
              <p className="m-0" style={{ color: "var(--muted)" }}>
                {authTab === "login"
                  ? "Your saved resume, tracker and city."
                  : authTab === "register"
                  ? "One account for your resume, job matches and tracker."
                  : "Enter your email, your current password and a new one of 8 or more characters."}
              </p>
            </div>

            {/* Auth Tab Switcher */}
            <div className="grid grid-cols-3 gap-1.5 bg-[var(--page)] p-1.5 rounded-xl border border-[var(--rule)] text-center">
              <button
                type="button"
                onClick={() => { setAuthTab("login"); setErrorMsg(null); setSuccessMsg(null); }}
                className={`min-h-[44px] text-[14px] font-semibold rounded-lg transition-colors ${
                  authTab === "login" ? "bg-[var(--ink)] text-white" : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => { setAuthTab("register"); setErrorMsg(null); setSuccessMsg(null); }}
                className={`min-h-[44px] text-[14px] font-semibold rounded-lg transition-colors ${
                  authTab === "register" ? "bg-[var(--ink)] text-white" : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => { setAuthTab("reset"); setErrorMsg(null); setSuccessMsg(null); }}
                className={`min-h-[44px] text-[14px] font-semibold rounded-lg transition-colors ${
                  authTab === "reset" ? "bg-[var(--ink)] text-white" : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                Change password
              </button>
            </div>

            {errorMsg && (
              <div className="border border-[var(--band-fair)] p-3 rounded-xl text-[15px] space-y-2">
                <div role="alert">{errorMsg}</div>
                {errorMsg.includes("already registered") && (
                  <button
                    type="button"
                    onClick={() => {
                      setLoginEmail(regEmail || loginEmail);
                      setAuthTab("login");
                      setErrorMsg(null);
                    }}
                    className="btn-ink min-h-[40px] !py-1.5"
                  >
                    Sign in instead
                  </button>
                )}
              </div>
            )}

            {successMsg && (
              <div className="border border-[var(--band-good)] p-3 rounded-xl text-[15px]">
                {successMsg}
              </div>
            )}

            {/* SIGN IN FORM */}
            {authTab === "login" && (
              <form onSubmit={handleLoginSubmit} method="POST" className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="login-username" className="text-[15px] font-semibold">Email</label>
                  <input
                    id="login-username"
                    name="username"
                    type="email"
                    required
                    autoComplete="username"
                    placeholder="you@example.com"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label htmlFor="login-password" className="text-[15px] font-semibold">Password</label>
                  </div>
                  <input
                    id="login-password"
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-ink w-full min-h-[48px] justify-center disabled:opacity-50"
                >
                  {loading ? "Signing in" : "Sign in"}
                </button>
              </form>
            )}

            {/* REGISTER FORM */}
            {authTab === "register" && (
              <form onSubmit={handleRegisterSubmit} method="POST" className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="reg-name" className="text-[15px] font-semibold">Full name</label>
                  <input
                    id="reg-name"
                    name="name"
                    type="text"
                    required
                    autoComplete="name"
                    placeholder="Your full name"
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-email" className="text-[15px] font-semibold">Email</label>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-password" className="text-[15px] font-semibold">Password, 8 or more characters</label>
                  <input
                    id="reg-password"
                    name="new-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reg-role" className="text-[15px] font-semibold">Account type</label>
                  <select
                    id="reg-role"
                    value={regRole}
                    onChange={(e) => setRegRole(e.target.value as any)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  >
                    <option value="job_seeker">Job seeker</option>
                    <option value="recruiter">Recruiter</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-ink w-full min-h-[48px] justify-center disabled:opacity-50"
                >
                  {loading ? "Creating account" : "Create account"}
                </button>
              </form>
            )}

            {/* RESET PASSWORD FORM */}
            {authTab === "reset" && (
              <form onSubmit={handleResetSubmit} method="POST" className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="reset-email" className="text-[15px] font-semibold">Email</label>
                  <input
                    id="reset-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reset-current" className="text-[15px] font-semibold">Current password</label>
                  <input
                    id="reset-current"
                    name="current-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="Your current password"
                    value={resetCurrent}
                    onChange={(e) => setResetCurrent(e.target.value)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="reset-password" className="text-[15px] font-semibold">New password, 8 or more characters</label>
                  <input
                    id="reset-password"
                    name="new-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Enter new 8+ character password"
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    className="w-full bg-white border border-[var(--rule)] rounded-xl px-4 min-h-[44px] text-[15px]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-ink w-full min-h-[48px] justify-center disabled:opacity-50"
                >
                  {loading ? "Changing password" : "Change password"}
                </button>
              </form>
            )}

          </div>
        </div>
      ) : (
        <section aria-labelledby="who" className="mx-auto max-w-2xl space-y-6 rounded-[20px] border bg-white p-6" style={{ borderColor: "var(--rule)" }}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 id="who" className="m-0 truncate font-display text-[36px] font-black leading-none" title={user.full_name}>{user.full_name}</h2>
              <p className="m-0 mt-2 truncate" style={{ color: "var(--muted)" }}>{user.email}</p>
            </div>
            <button type="button" onClick={() => logout()} className="btn-line min-h-[44px]">Sign out</button>
          </div>
          <nav aria-label="Your things">
            <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-3">
              {[
                { href: "/", label: "Your city" },
                { href: "/applications", label: "Application tracker" },
                { href: "/analyzer", label: "Your resume" },
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="flex min-h-[44px] items-center rounded-xl border px-4 font-semibold no-underline" style={{ borderColor: "var(--rule)" }}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </section>
      )}
    </div>
  );
}
