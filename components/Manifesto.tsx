"use client";

import { useRef, type ReactNode } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "motion/react";

type Segment = { text: string; highlight: boolean };

/**
 * Splits the statement into words, each made of segments. Text in [brackets] is highlighted;
 * a bracket can span several words, and punctuation outside it stays plain: "[feel right]."
 */
function parse(text: string): Segment[][] {
  const words: Segment[][] = [];
  let word: Segment[] = [];
  let highlight = false;
  let run = "";

  const flushRun = () => {
    if (run) word.push({ text: run, highlight });
    run = "";
  };

  for (const ch of text) {
    if (ch === "[" || ch === "]") {
      flushRun();
      highlight = ch === "[";
    } else if (ch === " ") {
      flushRun();
      if (word.length) words.push(word);
      word = [];
    } else {
      run += ch;
    }
  }
  flushRun();
  if (word.length) words.push(word);
  return words;
}

/** A statement that lights up word by word as it scrolls through the viewport. */
export default function Manifesto({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  // Fully lit once the paragraph's last line is three quarters down the screen,
  // so it is entirely readable well before it reaches the middle.
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.9", "end 0.75"] });
  const words = parse(text);

  return (
    <p
      ref={ref}
      className="max-w-[19ch] text-[clamp(2.125rem,5vw,5.25rem)] leading-[1.04] font-semibold tracking-[-0.015em] wdth-100 md:max-w-[21ch]"
    >
      {words.map((segments, i) => (
        <Word key={i} progress={scrollYProgress} range={[i / words.length, (i + 1) / words.length]}>
          {segments.map((s, j) =>
            s.highlight ? (
              <span key={j} className="text-signal">
                {s.text}
              </span>
            ) : (
              s.text
            ),
          )}
        </Word>
      ))}
    </p>
  );
}

function Word({
  children,
  progress,
  range,
}: {
  children: ReactNode;
  progress: MotionValue<number>;
  range: [number, number];
}) {
  const opacity = useTransform(progress, range, [0.13, 1]);
  return (
    <>
      <motion.span style={{ opacity }}>{children}</motion.span>{" "}
    </>
  );
}
