"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function JobBoardRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/jobs");
  }, [router]);

  return (
    <p role="status" className="py-24 text-center" style={{ color: "var(--muted)" }}>
      Opening the job feed.
    </p>
  );
}
