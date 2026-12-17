"use client";

import React, { Suspense } from "react";
import JobDetailClient from "../[id]/JobDetailClient";

export default function JobDetailPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="py-24 text-center" style={{ color: "var(--muted)" }}>
          Loading the job.
        </p>
      }
    >
      <JobDetailClient id="" />
    </Suspense>
  );
}
