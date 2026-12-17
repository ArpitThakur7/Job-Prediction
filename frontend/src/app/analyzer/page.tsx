"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import FormattedMarkdown from "@/components/FormattedMarkdown";
import ScoreBreakdown from "@/components/score/ScoreBreakdown";
import { salvoClient } from "@/lib/salvoClient";
import { bandBadgeStyle, bandFor } from "@/lib/jobScore";

interface MatchResult {
  job_id: string;
  title: string;
  company: string;
  location: string;
  match_score: string;
  raw_score: number;
  /** 0-100 fit of this resume to the job, with its parts (backend fit scorer). */
  fit_score?: number;
  parts?: Record<string, { points: number; max: number }>;
  matched_skills?: string[];
  missing_skills?: string[];
  required_skills: string[];
  salary_min: number | null;
  salary_max: number | null;
}

export default function ResumeAnalyzer() {
  const { resumeData, setResume, apiBase, user, token, groqApiKey, pineconeApiKey, primaryProvider } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [paperPlaneFly, setPaperPlaneFly] = useState<boolean>(false);
  const [step, setStep] = useState<number>(resumeData ? 2 : 1);
  const [uploading, setUploading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [matchResults, setMatchResults] = useState<MatchResult[]>([]);
  const [matchLoading, setMatchLoading] = useState<boolean>(false);
  const [matchError, setMatchError] = useState(false);
  const [ragInsight, setRagInsight] = useState<string>("");
  const [ragLoading, setRagLoading] = useState<boolean>(false);
  // "Use as my resume": the uploaded file becomes the master resume that scoring and tailoring read.
  const [master, setMaster] = useState<"unknown" | "empty" | "set">("unknown");
  const [saveState, setSaveState] = useState<"" | "saving" | "saved" | "error">("");

  useEffect(() => {
    salvoClient
      .getResume()
      .then((r) => setMaster(r?.content?.trim() ? "set" : "empty"))
      .catch(() => setMaster("unknown"));
  }, []);

  const saveAsMyResume = async (resumeId: string) => {
    setSaveState("saving");
    try {
      const res = await fetch(`${apiBase}/api/resume/${encodeURIComponent(resumeId)}/markdown`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error(String(res.status));
      const { markdown } = await res.json();
      await salvoClient.updateResume(markdown);
      setMaster("set");
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  };

  const candidatePresets = [
    {
      id: "res_stack_mern_01",
      name: "Alex Chen",
      role: "Senior MERN Stack Developer",
      skills: ["MERN", "MongoDB", "Express", "React", "Node.js", "TypeScript", "REST", "Git", "Docker"],
      experience_years: 5.5,
      education: "Bachelor of Science",
      category: "Engineering",
      tag: "⚡ MERN Stack",
      color: "#10B981",
      summary: "Full-Stack Engineer with 5.5+ years building scalable MERN web applications with TypeScript.",
    },
    {
      id: "res_stack_dotnet_01",
      name: "Sarah Jenkins",
      role: "Lead .NET Cloud Solutions Architect",
      skills: [".NET", ".NET Core", "C#", "ASP.NET Core", "Entity Framework", "Azure", "Microservices", "SQL"],
      experience_years: 7.0,
      education: "Master of Science",
      category: "Engineering",
      tag: "🟣 .NET & C#",
      color: "#8B5CF6",
      summary: "Enterprise Architect with 7 years specializing in .NET Core, ASP.NET Core, and Azure microservices.",
    },
    {
      id: "res_stack_python_01",
      name: "David Kumar",
      role: "Senior Python AI/ML Engineer",
      skills: ["Python", "FastAPI", "PyTorch", "LangChain", "Transformers", "NLP", "Docker", "Pandas", "Scikit-learn"],
      experience_years: 6.0,
      education: "Master of Science",
      category: "Data Science",
      tag: "🐍 Python & AI",
      color: "#3B82F6",
      summary: "AI systems engineer with 6 years experience deploying neural language models and FastAPI services.",
    },
    {
      id: "res_stack_typescript_01",
      name: "Elena Rostova",
      role: "Full-Stack TypeScript & React Engineer",
      skills: ["TypeScript", "React", "Next.js", "Node.js", "GraphQL", "Tailwind CSS", "CI/CD", "Jest"],
      experience_years: 4.5,
      education: "Bachelor of Science",
      category: "Engineering",
      tag: "🔷 TypeScript & React",
      color: "#06B6D4",
      summary: "Full-stack engineer with 4.5+ years delivering reactive 3D interfaces in Next.js, React 19, and Node.js.",
    },
  ];

  const handleSelectPreset = (preset: typeof candidatePresets[0]) => {
    const mockResume = {
      resume_id: preset.id,
      candidate_name: preset.name,
      email: `${preset.name.toLowerCase().replace(" ", ".")}@example.com`,
      phone: "+1-555-0100",
      skills: preset.skills,
      experience_years: preset.experience_years,
      education: preset.education,
      category: preset.category,
      raw_text: `${preset.name} - ${preset.role}\nSkills: ${preset.skills.join(", ")}`,
      ats_score: {
        total_score: 94,
        grade: "Strong Match",
        categories: {
          skills_depth: 96,
          experience_relevance: 92,
          education: 88,
          impact_quantification: 90,
          formatting: 96,
        },
      },
    };
    setResume(preset.id, mockResume);
    setSuccessMsg(`Loaded benchmark candidate: ${preset.name} (${preset.role})`);
    setErrorMsg(null);
    setStep(2);
    fetchMatchPredictions(preset.id, mockResume);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selectedFile = e.target.files[0];
      if (selectedFile.type !== "application/pdf") {
        setErrorMsg("Only PDF document files are supported.");
        setFile(null);
        return;
      }
      setFile(selectedFile);
      setStep(2);
      setErrorMsg(null);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.type !== "application/pdf") {
        setErrorMsg("Only PDF document files are supported.");
        return;
      }
      setFile(droppedFile);
      setStep(2);
      setErrorMsg(null);
      
      // Trigger 3D paper plane flying animation
      setPaperPlaneFly(true);
      setTimeout(() => setPaperPlaneFly(false), 1400);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setErrorMsg("Please attach a valid PDF document.");
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const formData = new FormData();
    formData.append("file", file);
    try {
      // Signed-in uploads are attributed from the token on the server; anonymous ones go to "guest".
      const res = await fetch(`${apiBase}/resume/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });

      if (res.status === 200) {
        const data = await res.json();
        setResume(data.resume_id, data);
        setSuccessMsg(`Resume parsed successfully: ${file.name}`);
        setFile(null);
        setStep(3);
        // First resume and signed in: it becomes the master resume without asking.
        if (token && master === "empty") saveAsMyResume(data.resume_id);

        fetchMatchPredictions(data.resume_id, data);
      } else {
        setErrorMsg("The resume couldn't be read. Check that it's a PDF or Word file, then try again.");
      }
    } catch (err) {
      setErrorMsg("The scoring service isn't running, so the resume couldn't be uploaded. Start the backend, then try again.");
    } finally {
      setUploading(false);
    }
  };

  const fetchMatchPredictions = async (resumeId: string, rData?: any) => {
    setMatchLoading(true);
    setMatchError(false);
    try {
      const res = await fetch(`${apiBase}/match/resume/${resumeId}?top_k=10`);
      if (res.status === 200) {
        const body = await res.json();
        const matches = body?.data?.matches || [];
        setMatchResults(matches);
      }
    } catch (err) {
      console.warn("Match fetch failed:", err);
      setMatchError(true);
    } finally {
      setMatchLoading(false);
    }

    // Fetch RAG AI insight about the resume
    fetchRagInsight(rData || resumeData);
  };

  const fetchRagInsight = async (rData: any) => {
    if (!rData) return;
    setRagLoading(true);
    const skills = rData.skills || [];
    const skillsStr = skills.slice(0, 10).join(", ");
    const question = `Based on a candidate with skills: ${skillsStr}, education: ${rData.education || "N/A"}, and ${rData.experience_years || 0} years of experience in ${rData.category || "technology"} — what are the best career recommendations and skill gaps to fill?`;

    try {
      const payload = {
        question,
        session_id: `analyzer-${rData.resume_id || user?.id || "guest"}-${Date.now()}`,
        primary_provider: primaryProvider || "groq",
        groq_api_key: groqApiKey || null,
        pinecone_api_key: pineconeApiKey || null,
      };
      const res = await fetch(`${apiBase}/chat/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.status === 200) {
        const body = await res.json();
        const answer = body?.data?.answer || "";
        setRagInsight(answer);
      }
    } catch (err) {
      setRagInsight("Career coach notes need the scoring service running and an AI key in Settings.");
    } finally {
      setRagLoading(false);
    }
  };

  const handleRemoveData = () => {
    if (confirm("Are you sure you want to clear active candidate profile data?")) {
      setResume("", null);
      setSuccessMsg(null);
      setStep(1);
      setMatchResults([]);
      setRagInsight("");
    }
  };

  const handleStepClick = (targetStep: number) => {
    // Can only go to step 2 if file selected or resumeData exists
    if (targetStep === 2 && !file && !resumeData) return;
    // Can only go to step 3 if resumeData exists (upload completed)
    if (targetStep === 3 && !resumeData) return;
    setStep(targetStep);
    
    // If going to step 3 and we have resume data but no matches yet, fetch them
    if (targetStep === 3 && resumeData && matchResults.length === 0) {
      fetchMatchPredictions(resumeData.resume_id, resumeData);
    }
  };

  const cleanCandidateName = (name?: string) => {
    if (!name) return "Candidate";
    const cleaned = name.replace(/^[|\-•*–\s]+/, "").replace(/[|\-•*–\s]+$/, "").trim();
    if (cleaned.includes("linkedin.com") || cleaned.includes("http") || cleaned.includes("@") || cleaned.startsWith("|")) {
      const match = cleaned.match(/linkedin\.com\/in\/([a-zA-Z0-9_\-]+)/i);
      if (match && match[1]) {
        const handle = match[1].replace(/[0-9_]+$/, "");
        return handle.replace(/([A-Z])/g, " $1").trim().replace(/^./, (s) => s.toUpperCase());
      }
      return "Candidate";
    }
    return cleaned || "Candidate";
  };

  // Sample profiles ("res_stack_*") aren't real uploads, so they can't become your resume.
  const masterResumeBox = () =>
    resumeData?.resume_id && !String(resumeData.resume_id).startsWith("res_stack_") ? (
      <section className="glass-panel p-6" aria-labelledby="master">
        <h2 id="master" className="m-0 mb-1 text-[26px] font-extrabold leading-none">Your resume for scoring and tailoring</h2>
        {!token ? (
          <p className="m-0" style={{ color: "var(--muted)" }}>
            <Link href="/account" className="font-semibold underline underline-offset-4">Sign in</Link> to save this as your resume. Until then, job scores and tailoring use the resume already saved.
          </p>
        ) : saveState === "saved" ? (
          <p role="status" className="m-0">Saved as your resume. Your job scores are updating to match it.</p>
        ) : (
          <>
            <p className="m-0 mb-3" style={{ color: "var(--muted)" }}>
              {master === "set"
                ? "You already have a saved resume. Replace it with this upload? Every job is rescored, and tailoring uses the new one."
                : "Save this upload as your resume, so job scores and tailoring use it. You can edit it in Resume studio."}
            </p>
            <button type="button" onClick={() => saveAsMyResume(resumeData.resume_id)} disabled={saveState === "saving"} className="btn-ink min-h-[44px] disabled:opacity-60">
              {saveState === "saving" ? "Saving" : master === "set" ? "Replace my resume" : "Use as my resume"}
            </button>
            {saveState === "error" && (
              <p role="alert" className="m-0 mt-2">
                It couldn&apos;t be saved. Check that the job engine and the backend are both running, then try again.
              </p>
            )}
          </>
        )}
      </section>
    ) : null;

  const getMetrics = () => {
    if (!resumeData) return null;
    const skills: string[] = resumeData.skills || resumeData.structured?.skills?.technical || [];
    // experience_years comes from the backend's work-dates reader; never fall back to counting jobs.
    const expYears = Number(resumeData.experience_years) || 0;
    const education: string | null = resumeData.education || resumeData.structured?.education?.[0]?.degree || null;
    const ats = resumeData.ats_score || {};
    const quality: number | null = ats.quality_score ?? ats.composite_score ?? null;
    return { skills, expYears, education, quality, breakdown: ats.breakdown || null };
  };

  const metrics = getMetrics();

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      
      {/* Step Indicator Bar — Clickable */}
      <div className="step-pill-bar max-w-2xl mx-auto shadow-sm">
        <div
          className={`step-pill ${step >= 1 ? "active" : ""} cursor-pointer touch-manipulation`}
          onClick={() => handleStepClick(1)}
        >
          <span className="hidden sm:inline">1. Select PDF Resume</span>
          <span className="sm:hidden">1. Upload</span>
        </div>
        <div
          className={`step-pill ${step >= 2 ? "active" : ""} ${!file && !resumeData ? "opacity-40 cursor-not-allowed" : "cursor-pointer"} touch-manipulation`}
          onClick={() => handleStepClick(2)}
        >
          <span className="hidden sm:inline">2. Check what we read</span>
          <span className="sm:hidden">2. Inspect</span>
        </div>
        <div
          className={`step-pill ${step >= 3 ? "active" : ""} ${!resumeData ? "opacity-40 cursor-not-allowed" : "cursor-pointer"} touch-manipulation`}
          onClick={() => handleStepClick(3)}
        >
          <span className="hidden sm:inline">3. Job matches</span>
          <span className="sm:hidden">3. Matches</span>
        </div>
      </div>

      {/* ============ STEP 1: SELECT PDF RESUME ============ */}
      {step === 1 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-6 space-y-6">
            <div className="glass-panel p-6 shadow-xl">
              <div className="space-y-4">
                <h3 className="text-xl font-bold font-heading text-slate-900 flex items-center gap-2">
                  <span>📄</span> Resume Upload Platform
                </h3>

                {errorMsg && (
                  <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs font-medium">
                    ⚠️ {errorMsg}
                  </div>
                )}
                {successMsg && (
                  <div className="bg-emerald-50 border border-emerald-200 text-[#10B981] p-3 rounded-xl text-xs font-medium">
                    ✓ {successMsg}
                  </div>
                )}

                <form onSubmit={(e) => { e.preventDefault(); if (file) setStep(2); }} className="space-y-5">
                  {/* 3D Floating Drag-and-Drop Platform Zone */}
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    style={{
                      transform: isDragOver ? "perspective(600px) rotateX(6deg) scale(1.02)" : "perspective(600px) rotateX(3deg)",
                      transition: "all 0.3s cubic-bezier(0.23, 1, 0.32, 1)",
                    }}
                    className={`relative border-2 border-dashed rounded-2xl p-8 text-center transition-all bg-gradient-to-b from-white/90 to-[#EEF2FF]/80 group cursor-pointer shadow-md ${
                      isDragOver
                        ? "border-[#4F46E5] ring-4 ring-[#4F46E5]/20 shadow-2xl"
                        : "border-[#E0E7FF] hover:border-[#4F46E5]/50"
                    }`}
                  >
                    {paperPlaneFly && (
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-30">
                        <span className="text-5xl animate-bounce transform -rotate-45">✈️</span>
                      </div>
                    )}

                    <input
                      type="file"
                      id="resume-file"
                      accept=".pdf"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <label htmlFor="resume-file" className="cursor-pointer block space-y-3">
                      <div className="w-16 h-16 rounded-2xl bg-[#E0E7FF] text-[#4F46E5] flex items-center justify-center text-3xl mx-auto shadow-inner group-hover:scale-110 transition-transform">
                        📁
                      </div>
                      <span className="text-base font-bold text-slate-900 block font-heading">
                        {file ? file.name : "Drop PDF Resume or Click to Browse"}
                      </span>
                      <span className="text-xs text-slate-500 block font-mono">
                        {file ? `${(file.size / 1024).toFixed(1)} KB` : "Supports standard PDF formats (Max 10MB)"}
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={!file}
                    className="btn-primary-glow w-full py-4 rounded-full font-heading font-extrabold text-sm tracking-wide disabled:opacity-40 cursor-pointer"
                  >
                    Check what we read
                  </button>
                </form>
              </div>
            </div>

            {/* Show previous resume data if exists */}
            {resumeData && (
              <div className="glass-panel p-6 shadow-lg">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold font-heading text-slate-900 text-base">Previously Uploaded Resume</h4>
                    <span className="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-xs font-mono font-bold border border-emerald-200">
                      ✓ Analyzed
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    <strong>{resumeData.candidate_name}</strong> — {(resumeData.skills || []).length} skills detected. Click &quot;Inspect Credentials&quot; to view details.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setStep(2)}
                      className="flex-1 py-2 rounded-full bg-[#E0E7FF] text-[#4F46E5] font-bold text-xs font-mono hover:bg-[#c7d2fe] transition-all cursor-pointer"
                    >
                      View Credentials
                    </button>
                    <button
                      onClick={() => { setStep(3); if (matchResults.length === 0) fetchMatchPredictions(resumeData.resume_id, resumeData); }}
                      className="flex-1 py-2 rounded-full bg-[#4F46E5] text-white font-bold text-xs font-mono hover:bg-[#4338ca] transition-all cursor-pointer"
                    >
                      See matches
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Tech Stack Candidate Presets */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-base font-bold font-heading text-slate-900">Sample profiles</h4>
                <p className="text-xs text-slate-500">No resume to hand? Try the page with a made-up profile. Samples can&apos;t be saved as your resume.</p>
              </div>
              <span className="text-[10px] font-mono font-bold bg-[#E0E7FF] text-[#4F46E5] px-2.5 py-1 rounded-full border border-[#c7d2fe]">
                1-Click Test
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {candidatePresets.map((preset) => (
                <button type="button" key={preset.id} onClick={() => handleSelectPreset(preset)} className="glass-panel p-4 flex flex-col justify-between text-left transition-colors cursor-pointer group">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full text-white shadow-xs" style={{ backgroundColor: preset.color }}>
                        {preset.tag}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 font-semibold">{preset.experience_years}y exp</span>
                    </div>

                    <h5 className="font-bold text-slate-900 text-sm group-hover:text-[#4F46E5] transition-colors">{preset.name}</h5>
                    <p className="text-[11px] text-slate-500 font-medium line-clamp-1">{preset.role}</p>

                    <div className="flex flex-wrap gap-1 pt-1">
                      {preset.skills.slice(0, 4).map((sk) => (
                        <span key={sk} className="text-[9px] font-mono bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
                          {sk}
                        </span>
                      ))}
                      {preset.skills.length > 4 && (
                        <span className="text-[9px] font-mono text-slate-400">+{preset.skills.length - 4}</span>
                      )}
                    </div>
                  </div>

                  <span className="mt-3 block w-full rounded-lg py-2 text-center text-[13px] font-semibold text-white" style={{ background: "var(--ink)" }}>
                    Try this sample profile
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============ STEP 2: INSPECT CREDENTIALS ============ */}
      {step === 2 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left Column: File Details + Upload Button */}
          <div className="lg:col-span-6 space-y-6">
            <div className="glass-panel p-6 shadow-xl">
              <div className="space-y-4">
                <h3 className="text-xl font-bold font-heading text-slate-900 flex items-center gap-2">
                  <span>🔍</span> Inspect & Upload
                </h3>

                {errorMsg && (
                  <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs font-medium">
                    ⚠️ {errorMsg}
                  </div>
                )}
                {successMsg && (
                  <div className="bg-emerald-50 border border-emerald-200 text-[#10B981] p-3 rounded-xl text-xs font-medium">
                    ✓ {successMsg}
                  </div>
                )}

                {/* File Info */}
                {file && (
                  <div className="bg-gradient-to-r from-[#EEF2FF] to-white border border-[#E0E7FF] rounded-2xl p-4 flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-[#4F46E5] text-white flex items-center justify-center text-xl shadow-lg">
                      📄
                    </div>
                    <div className="flex-1">
                      <p className="font-bold text-slate-900 text-sm font-heading">{file.name}</p>
                      <p className="text-xs text-slate-500 font-mono">{(file.size / 1024).toFixed(1)} KB • PDF Document</p>
                    </div>
                    <button
                      onClick={() => { setFile(null); setStep(1); }}
                      className="text-red-500 hover:text-red-700 text-xs font-bold cursor-pointer"
                    >
                      ✕ Remove
                    </button>
                  </div>
                )}

                {/* Upload & Analyze Button */}
                {file ? (
                  <form onSubmit={handleUpload}>
                    <button
                      type="submit"
                      disabled={uploading}
                      className="btn-primary-glow w-full py-4 rounded-full font-heading font-extrabold text-sm tracking-wide disabled:opacity-40 cursor-pointer"
                    >
                      {uploading ? (
                        <span className="flex items-center justify-center gap-2">
                          <span>Reading your resume</span>
                        </span>
                      ) : (
                        "Upload resume"
                      )}
                    </button>
                  </form>
                ) : resumeData ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStep(3);
                      if (matchResults.length === 0) fetchMatchPredictions(resumeData.resume_id, resumeData);
                    }}
                    className="btn-primary-glow w-full py-4 rounded-full font-heading font-extrabold text-sm tracking-wide cursor-pointer text-center"
                  >
                    Check what we read
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="btn-primary-glow w-full py-4 rounded-full font-heading font-extrabold text-sm tracking-wide opacity-40 cursor-not-allowed"
                  >
                    Select a File or Preset First
                  </button>
                )}

                {/* If we already have resume data, show quick view */}
                {!file && resumeData && (
                  <div className="text-center pt-2">
                    <p className="text-xs text-slate-500 font-mono">Benchmark profile loaded. Click above to view neural matches.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Parsed Resume Credential Details */}
            {resumeData && (
              <div className="glass-panel p-6 shadow-lg">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold font-heading text-slate-900 text-base">Candidate Credentials</h4>
                    <span className="px-3 py-1 bg-[#E0E7FF] text-[#4F46E5] rounded-full text-xs font-mono font-bold">
                      {resumeData.category || "Verified Profile"}
                    </span>
                  </div>
                  <div className="space-y-2 text-xs font-mono">
                    <div className="flex justify-between py-1.5 border-b border-slate-200">
                      <span className="text-slate-500">Name:</span>
                      <span className="font-bold text-slate-900">{cleanCandidateName(resumeData.candidate_name)}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-200">
                      <span className="text-slate-500">Email:</span>
                      <span className="font-bold text-slate-900">{resumeData.email || "N/A"}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-200">
                      <span className="text-slate-500">Experience Stage:</span>
                      <span className="font-bold text-slate-900">{metrics && metrics.expYears > 0 ? `${metrics.expYears.toFixed(1)} years of work` : "No paid work yet (fresher)"}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-slate-200">
                      <span className="text-slate-500">Education:</span>
                      <span className="font-bold text-slate-900">{metrics?.education || "Not found"}</span>
                    </div>
                    <div className="flex justify-between py-1.5">
                      <span className="text-slate-500">Resume ID:</span>
                      <span className="font-bold text-slate-500 text-[10px]">{resumeData.resume_id || "N/A"}</span>
                    </div>
                  </div>
                  
                  {/* Skills List */}
                  {resumeData.skills && resumeData.skills.length > 0 && (
                    <div className="pt-2">
                      <p className="mb-2 text-[14px] font-semibold">Skills found ({resumeData.skills.length})</p>
                      <div className="flex flex-wrap gap-1.5">
                        {resumeData.skills.slice(0, 20).map((skill: string, idx: number) => (
                          <span key={idx} className="rounded-full border bg-white px-2.5 py-0.5 text-[13px]" style={{ borderColor: "var(--rule)" }}>
                            {skill}
                          </span>
                        ))}
                        {resumeData.skills.length > 20 && (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-500 rounded-full text-[10px] font-mono">
                            +{resumeData.skills.length - 20} more
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: 3D Skill Cloud + Scores */}
          <div className="lg:col-span-6 space-y-6">
            {resumeData && metrics ? (
              <>
                <section className="glass-panel p-6" aria-labelledby="quality">
                  <h2 id="quality" className="m-0 mb-1 text-[26px] font-extrabold leading-none">Resume quality</h2>
                  <p className="m-0 mb-3 text-[14px]" style={{ color: "var(--muted)" }}>
                    How well the resume reads to an applicant tracking system: layout, sections and keywords. It isn&apos;t a fit to any job; each job gets its own fit score.
                  </p>
                  {metrics.quality !== null ? (
                    <p className="m-0 flex items-baseline gap-2">
                      <span className="font-display text-[48px] font-black leading-none tabular">{metrics.quality}</span>
                      <span style={{ color: "var(--muted)" }}>out of 100</span>
                    </p>
                  ) : (
                    <p className="m-0" style={{ color: "var(--muted)" }}>Not scored for this upload.</p>
                  )}
                </section>

                {masterResumeBox()}

                <button
                  onClick={() => { setStep(3); if (matchResults.length === 0 && resumeData) fetchMatchPredictions(resumeData.resume_id, resumeData); }}
                  className="btn-ink min-h-[48px] w-full justify-center"
                >
                  See how you fit live jobs
                </button>
              </>
            ) : (
              <div className="glass-panel p-12 text-center text-slate-500 h-full flex flex-col items-center justify-center space-y-4 shadow-xl">
                <h2 className="m-0 text-[26px] font-extrabold">Upload a resume to start</h2>
                <p className="m-0 max-w-sm" style={{ color: "var(--muted)" }}>
                  We read your skills, education and work dates, then score you against live jobs.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============ STEP 3: JOB MATCHES ============ */}
      {step === 3 && (
        <div className="space-y-8">
          {/* Match Results Header */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h2 className="m-0 font-display text-[36px] font-black leading-none">How you fit live jobs</h2>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setStep(2)}
                className="px-4 py-2 rounded-full bg-white border border-slate-200 text-slate-600 font-bold text-xs font-mono hover:bg-slate-50 transition-all cursor-pointer"
              >
                Back
              </button>
              <button
                onClick={handleRemoveData}
                className="px-4 py-2 rounded-full border border-red-200 text-red-600 bg-red-50 hover:bg-red-100 font-bold text-xs font-mono transition-all cursor-pointer"
              >
                Remove this resume
              </button>
            </div>
          </div>

          {matchLoading ? (
            <p role="status" className="glass-panel p-12 text-center" style={{ color: "var(--muted)" }}>
              Scoring you against live jobs.
            </p>
          ) : matchResults.length > 0 ? (
            <section aria-labelledby="matches">
              <h2 id="matches" className="m-0 mb-1 text-[30px] font-extrabold leading-none">
                Your best {matchResults.length} matches from the latest scan
              </h2>
              <p className="m-0 mb-4" style={{ color: "var(--muted)" }}>
                The same fit score the job feed uses, with what counted for and against you.
              </p>
              <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
                {matchResults.map((match, idx) => {
                  const score = match.fit_score ?? Math.round((match.raw_score || 0) * 100);
                  return (
                    <li key={match.job_id || idx} className="rounded-[20px] border bg-white p-5" style={{ borderColor: "var(--rule)" }}>
                      <div className="mb-3 flex items-start gap-3">
                        <span className="rounded-md px-1.5 py-1 font-display text-[22px] font-black leading-none tabular" style={bandBadgeStyle(bandFor(score))}>
                          {score}
                        </span>
                        <div className="min-w-0">
                          <b className="block truncate font-semibold" title={match.title}>{match.title}</b>
                          <span className="block truncate text-[14px]" style={{ color: "var(--muted)" }}>
                            {[match.company, match.location].filter(Boolean).join(", ")}
                          </span>
                        </div>
                      </div>
                      {match.parts ? (
                        <ScoreBreakdown score={score} parts={match.parts} matchedSkills={match.matched_skills} missingSkills={match.missing_skills} />
                      ) : null}
                      {match.job_id?.startsWith("http") && (
                        <Link href={`/jobs/detail?url=${encodeURIComponent(match.job_id)}`} className="mt-3 inline-block min-h-[44px] py-2 font-semibold underline underline-offset-4">
                          Open the job
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : matchError ? (
            <p role="alert" className="glass-panel p-8 text-center">
              The scoring service isn&apos;t running, so there are no matches to show. Start the backend, then come back to this step.
            </p>
          ) : (
            <div className="glass-panel p-8 text-center">
              <p className="m-0 font-display text-[26px] font-extrabold">No jobs to compare yet</p>
              <p className="m-0 mt-1" style={{ color: "var(--muted)" }}>
                Run a scan from the job feed, then come back to see how you fit.
              </p>
            </div>
          )}

          {/* RAG AI Career Insight */}
          <div className="glass-panel p-6 shadow-xl">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="m-0 text-[26px] font-extrabold leading-none">Career coach notes</h2>
              </div>
              {ragLoading ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>Writing notes on your resume.</span>
                </div>
              ) : ragInsight ? (
                <div className="rounded-xl p-4" style={{ background: "var(--page)" }}>
                  <FormattedMarkdown content={ragInsight} isDark={false} />
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Notes appear here after your matches load. They need an AI key in Settings.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
