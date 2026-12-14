"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

const Threads = dynamic(() => import("@/components/reactbits/Threads"), {
  ssr: false,
  loading: () => null,
});

let webgl2: boolean | undefined;

function hasWebgl2() {
  webgl2 ??= Boolean(document.createElement("canvas").getContext("webgl2"));
  return webgl2;
}

const noSubscribe = () => () => {};

function StaticRoutes() {
  return (
    <svg
      viewBox="0 0 1200 600"
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
      className="absolute inset-0 h-full w-full text-route opacity-40"
    >
      <path d="M-20 520 C 300 430, 520 560, 780 400 S 1100 300, 1220 340" stroke="currentColor" strokeWidth="2" />
      <path d="M-20 560 C 280 480, 560 600, 800 450 S 1080 360, 1220 400" stroke="currentColor" strokeWidth="1.5" />
      <path d="M-20 600 C 320 520, 540 640, 820 500 S 1060 420, 1220 460" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export function HeroThreads() {
  const reduce = usePrefersReducedMotion();
  const canDraw = useSyncExternalStore(noSubscribe, hasWebgl2, () => false);

  if (reduce || !canDraw) return <StaticRoutes />;

  return (
    <Threads
      color="#2E8C9A"
      accentColor="#DCE9EC"
      amplitude={1.2}
      distance={0.25}
      lineCount={36}
      thickness={0.5}
      speed={0.35}
      angle={-8}
      taper={0.7}
      fade={0.25}
      opacity={0.55}
      className="absolute inset-0"
    />
  );
}
