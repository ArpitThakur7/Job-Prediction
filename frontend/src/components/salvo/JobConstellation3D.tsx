"use client";

import React, { useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, Line } from "@react-three/drei";
import * as THREE from "three";
import { SalvoJob } from "@/lib/salvoClient";
import { fitColor, fitHex, fitLabel, jobScore } from "@/lib/jobScore";

interface Props {
  jobs: SalvoJob[];
  primary: string;
  ink: string;
  onPick?: (job: SalvoJob) => void;
}

type Node = { job: SalvoJob; score: number; pos: THREE.Vector3; size: number };

/** Distance from the bullseye encodes fit: 100 sits on the centre, 0 on the outer ring. */
const radiusFor = (score: number) => 0.4 + (1 - score / 100) * 2;
const RINGS = [75, 55, 0].map(radiusFor);

function layout(jobs: SalvoJob[]): Node[] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  return jobs.map((job, i) => {
    const score = jobScore(job);
    const r = radiusFor(score);
    const a = golden * i;
    return { job, score, pos: new THREE.Vector3(Math.cos(a) * r, 0.06, Math.sin(a) * r), size: 0.045 + (score / 100) * 0.05 };
  });
}

function circle(r: number): [number, number, number][] {
  return Array.from({ length: 97 }, (_, i) => {
    const a = (i / 96) * Math.PI * 2;
    return [Math.cos(a) * r, 0, Math.sin(a) * r];
  });
}

function Target({ jobs, primary, ink, onPick }: Props) {
  const group = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const nodes = useMemo(() => layout(jobs), [jobs]);
  const rings = useMemo(() => RINGS.map(circle), []);
  // Narrow panels shrink the board so the outer ring stays in frame.
  const fit = useThree((st) => Math.min(1, st.size.width / st.size.height / 0.8));
  const still = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useFrame((_, dt) => {
    if (group.current && !still && hovered === null) group.current.rotation.y += dt * 0.05;
  });

  return (
    <group ref={group} scale={fit}>
      {/* Score rings: strong fit, possible fit, the edge of the board */}
      {rings.map((pts, i) => (
        <Line key={i} points={pts} color={ink} lineWidth={i === 2 ? 1.4 : 1} transparent opacity={i === 2 ? 0.55 : 0.3} dashed={i !== 2} dashSize={0.08} gapSize={0.06} />
      ))}
      <Line points={[[-2.7, 0, 0], [2.7, 0, 0]]} color={ink} lineWidth={1} transparent opacity={0.12} />
      <Line points={[[0, 0, -2.7], [0, 0, 2.7]]} color={ink} lineWidth={1} transparent opacity={0.12} />

      {/* Bullseye: the resume everything is measured against */}
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[0.26, 0.26, 0.06, 48]} />
        <meshStandardMaterial color={primary} roughness={0.55} />
      </mesh>
      <Html center position={[0, 0.42, 0]} style={{ pointerEvents: "none" }}>
        <span className="font-mono-label whitespace-nowrap" style={{ color: ink }}>Your resume</span>
      </Html>

      {nodes.map((n, i) => (
        <group key={n.job.url} position={n.pos}>
          {/* A short shaft down to the board, so each job reads as a pin in the target */}
          <Line points={[[0, -0.06, 0], [0, n.size * 2.2, 0]]} color={ink} lineWidth={1} transparent opacity={0.35} />
          <mesh
            position={[0, n.size * 2.2, 0]}
            scale={hovered === i ? 1.6 : 1}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHovered(i);
              document.body.style.cursor = "pointer";
            }}
            onPointerOut={() => {
              setHovered(null);
              document.body.style.cursor = "";
            }}
            onClick={(e) => {
              e.stopPropagation();
              onPick?.(n.job);
            }}
          >
            <sphereGeometry args={[n.size, 20, 20]} />
            <meshStandardMaterial color={fitHex(n.score)} roughness={0.6} />
          </mesh>
          {hovered === i && (
            <Html position={[0, n.size * 2.2 + 0.3, 0]} center style={{ pointerEvents: "none" }}>
              <div className="glass-strong px-3 py-2 w-56 text-left">
                <p className="text-[13px] font-semibold leading-snug line-clamp-2">{n.job.title}</p>
                <p className="text-xs opacity-70 truncate">{n.job.company}</p>
                <p className="font-mono-label mt-1.5 tabular" style={{ color: fitColor(n.score) }}>
                  {n.score} / 100 · {fitLabel(n.score)}
                </p>
              </div>
            </Html>
          )}
        </group>
      ))}
    </group>
  );
}

export default function JobConstellation3D(props: Props) {
  return (
    <Canvas
      camera={{ position: [0, 5.4, 7.8], fov: 38 }}
      onCreated={({ camera }) => camera.lookAt(0, -0.35, 0)}
      dpr={[1, 1.75]}
      gl={{ antialias: true, alpha: true }}
      aria-label="Jobs placed on a target by how well they fit your resume"
    >
      <ambientLight intensity={1.1} />
      <directionalLight position={[3, 8, 4]} intensity={1.6} />
      <Target {...props} />
    </Canvas>
  );
}
