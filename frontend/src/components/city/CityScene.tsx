"use client";

import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Edges, OrthographicCamera } from "@react-three/drei";
import * as THREE from "three";
import { bandFor, bandHex } from "@/lib/jobScore";
import { cityLayout, type CityCell, type CityJob } from "./cityLayout";

const EMPTY_COLOR = "#DCE6EF";
const EDGE_COLOR = "#13263A";
const RISE_SECONDS = 1.1;
const STAGGER = 0.07;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export type CitySceneProps = {
  jobs: CityJob[];
  /** World units visible above and below the centre; smaller = closer. */
  zoomUnits: number;
  /** Ground offset so the city sits beside the copy on wide screens. */
  offset: [number, number, number];
  reduceMotion: boolean;
  active: boolean;
  focusedUrl: string | null;
  yawTarget: MutableRefObject<number>;
  invalidateRef: MutableRefObject<(() => void) | null>;
  onHover: (url: string | null) => void;
  onSelect: (url: string) => void;
};

export default function CityScene(props: CitySceneProps) {
  const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  return (
    <Canvas
      frameloop={props.active ? "demand" : "never"}
      dpr={[1, coarse ? 1.5 : 2]}
      gl={{ antialias: true, alpha: true }}
      aria-hidden
    >
      <hemisphereLight args={["#ffffff", "#C8D6E5", 1.1]} />
      <directionalLight position={[8, 14, 4]} intensity={1.8} />
      <City {...props} />
    </Canvas>
  );
}

function City({ jobs, zoomUnits, offset, reduceMotion, focusedUrl, yawTarget, invalidateRef, onHover, onSelect }: CitySceneProps) {
  const { size, invalidate } = useThree();
  const cells = useMemo(() => cityLayout(jobs), [jobs]);
  const group = useRef<THREE.Group>(null);
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const boosts = useRef<number[]>([]);
  const hovered = useRef<string | null>(null);
  const start = useRef<number | null>(null);
  const yaw = useRef(0);

  useEffect(() => {
    invalidateRef.current = invalidate;
    return () => {
      invalidateRef.current = null;
    };
  }, [invalidate, invalidateRef]);

  // New jobs: rise again from the ground.
  useEffect(() => {
    start.current = null;
    invalidate();
  }, [cells, invalidate]);

  useEffect(() => invalidate(), [focusedUrl, invalidate]);

  useFrame(({ clock }) => {
    if (start.current === null) start.current = clock.elapsedTime;
    const t = clock.elapsedTime - start.current;
    let moving = false;

    cells.forEach((cell, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      const p = reduceMotion ? 1 : Math.min(1, Math.max(0, (t - (cell.ix + cell.iz) * STAGGER) / RISE_SECONDS));
      if (p < 1) moving = true;
      const lifted = !!cell.job && (cell.job.url === hovered.current || cell.job.url === focusedUrl);
      const want = lifted ? 1.07 : 1;
      const b = boosts.current[i] ?? 1;
      const next = reduceMotion ? want : b + (want - b) * 0.2;
      if (Math.abs(want - next) > 0.002) moving = true;
      boosts.current[i] = next;
      const h = Math.max(0.01, cell.height * easeOutCubic(p) * next);
      mesh.scale.y = h;
      mesh.position.y = h / 2;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(lifted ? 0x1b2a3a : 0x000000);
    });

    const target = reduceMotion ? 0 : yawTarget.current;
    yaw.current += (target - yaw.current) * 0.08;
    if (Math.abs(target - yaw.current) > 0.001) moving = true;
    if (group.current) group.current.rotation.y = yaw.current;

    if (moving) invalidate();
  });

  const setHover = (url: string | null) => {
    if (hovered.current === url) return;
    hovered.current = url;
    onHover(url);
    invalidate();
  };

  return (
    <>
    {/* Zoom fits the view to the canvas height: `zoomUnits` world units above and below the centre. */}
    <OrthographicCamera makeDefault position={[12, 11, 12]} near={0.1} far={100} zoom={size.height / (2 * zoomUnits)} onUpdate={(c) => c.lookAt(0, 0, 0)} />
    <group ref={group} position={offset}>
      <mesh position={[0, -0.125, 0]}>
        <boxGeometry args={[9.4, 0.25, 9.4]} />
        <meshStandardMaterial color="#FFFFFF" roughness={0.9} />
      </mesh>
      {cells.map((cell, i) => (
        <Tower
          key={`${cell.ix}-${cell.iz}`}
          cell={cell}
          meshRef={(m) => (meshes.current[i] = m)}
          onOver={() => cell.job && setHover(cell.job.url)}
          onOut={() => setHover(null)}
          onClick={() => cell.job && onSelect(cell.job.url)}
        />
      ))}
    </group>
    </>
  );
}

function Tower({
  cell,
  meshRef,
  onOver,
  onOut,
  onClick,
}: {
  cell: CityCell;
  meshRef: (m: THREE.Mesh | null) => void;
  onOver: () => void;
  onOut: () => void;
  onClick: () => void;
}) {
  const color = cell.job ? bandHex(bandFor(cell.job.score)) : EMPTY_COLOR;
  return (
    <mesh
      ref={meshRef}
      position={[cell.x, 0, cell.z]}
      scale={[1, 0.01, 1]}
      onPointerOver={(e) => {
        e.stopPropagation();
        onOver();
      }}
      onPointerOut={onOut}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={color} roughness={0.55} />
      <Edges color={EDGE_COLOR} transparent opacity={0.35} />
    </mesh>
  );
}
