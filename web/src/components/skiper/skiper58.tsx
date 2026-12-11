"use client";

import { MotionConfig, motion } from "motion/react";

import { cn } from "@/lib/utils";

// Adaptado de Skiper 58 (TextRoll): solo el efecto de letras que ruedan al pasar
// el puntero. Las dos capas animadas quedan ocultas para lectores de pantalla y
// el texto se anuncia una vez. MotionConfig respeta prefers-reduced-motion.

const STAGGER = 0.025;

type TextRollProps = {
  children: string;
  className?: string;
  center?: boolean;
};

export function TextRoll({ children, className, center = false }: TextRollProps) {
  const letters = children.split("");
  const delayFor = (i: number) =>
    center ? STAGGER * Math.abs(i - (letters.length - 1) / 2) : STAGGER * i;

  return (
    <MotionConfig reducedMotion="user">
      <motion.span
        initial="initial"
        whileHover="hovered"
        className={cn("relative block overflow-hidden", className)}
      >
        <span className="sr-only">{children}</span>
        <span aria-hidden="true" className="block">
          {letters.map((l, i) => (
            <motion.span
              key={i}
              variants={{ initial: { y: 0 }, hovered: { y: "-100%" } }}
              transition={{ ease: "easeInOut", delay: delayFor(i) }}
              className="inline-block whitespace-pre"
            >
              {l}
            </motion.span>
          ))}
        </span>
        <span aria-hidden="true" className="absolute inset-0 block">
          {letters.map((l, i) => (
            <motion.span
              key={i}
              variants={{ initial: { y: "100%" }, hovered: { y: 0 } }}
              transition={{ ease: "easeInOut", delay: delayFor(i) }}
              className="inline-block whitespace-pre"
            >
              {l}
            </motion.span>
          ))}
        </span>
      </motion.span>
    </MotionConfig>
  );
}

/**
 * Skiper 58 — React + framer motion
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
