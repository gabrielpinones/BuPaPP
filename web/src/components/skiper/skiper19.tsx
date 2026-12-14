"use client";

import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";
import type { RefObject } from "react";

// Adaptado de Skiper 19 (trazo SVG que avanza con el scroll): en vez de la
// sección de demostración, dibuja el recorrido que se le pase en `d` mientras
// `target` cruza la pantalla. Con movimiento reducido el trazo aparece completo.

type ScrollRoutePathProps = {
  target: RefObject<HTMLElement | null>;
  d: string;
  viewBox: string;
  className?: string;
  strokeWidth?: number;
};

export function ScrollRoutePath({
  target,
  d,
  viewBox,
  className,
  strokeWidth = 6,
}: ScrollRoutePathProps) {
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target,
    offset: ["start 75%", "end 60%"],
  });

  return (
    <svg
      viewBox={viewBox}
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path
        d={d}
        stroke="currentColor"
        strokeOpacity={0.18}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {reduce ? (
        <path
          d={d}
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      ) : (
        <DrawnPath d={d} progress={scrollYProgress} strokeWidth={strokeWidth} />
      )}
    </svg>
  );
}

function DrawnPath({
  d,
  progress,
  strokeWidth,
}: {
  d: string;
  progress: MotionValue<number>;
  strokeWidth: number;
}) {
  const pathLength = useTransform(progress, [0, 1], [0.04, 1]);

  return (
    <motion.path
      d={d}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
      style={{ pathLength }}
    />
  );
}

/**
 * Skiper 19 — React + framer motion
 * Inspired by and adapted from https://comgio.ai/
 * We respect the original creators. This is an inspired rebuild with our own taste and does not claim any ownership.
 * These animations aren’t associated with the comgio.ai . They’re independent recreations meant to study interaction design
 *
 * License & Usage:
 * - Free to use and modify in both personal and commercial projects.
 * - Attribution to Skiper UI is required when using the free version.
 * - No attribution required with Skiper UI Pro.
 *
 * Author: @gurvinder-singh02
 * Website: https://gxuri.me
 * Twitter: https://x.com/gxuri__
 */
