"use client";

import { useEffect, useRef } from "react";
import { findVague } from "@/lib/briefready/rules";

const MESSAGES = [
  "Hi, need a modern website for my bakery, ASAP. Simple design please, budget is low.",
  "Can you make something like Amazon but cheap? All features etc.",
  "Bhai website chahiye dukaan ke liye, jaldi. Design accha hona chahiye.",
  "We want a professional site with a few pages. Maybe a blog later, not sure.",
  "Oru nalla website venam, pettennu. Photos njan ayakkam.",
  "It should be user friendly and fast, the usual stuff. When can you finish?",
  "Make it premium and clean. My cousin said it is easy, so price should be reasonable.",
  "Just a basic site, nothing much. Needed urgently for our event.",
];

type Word = { text: string; x: number; y: number; w: number; vague: boolean; phase: number };

/** A wall of client messages at night. Vague words are the lit windows; the pointer is a torch. */
export function MessageWall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-client") || "Georgia";
    const ROW = 38;
    const TORCH = 230;
    let words: Word[] = [];
    let width = 0;
    let height = 0;
    let pointer: { x: number; y: number } | null = null;
    let light = { x: 0, y: 0 };
    let frame = 0;
    let visible = true;
    let last = 0;

    const layout = () => {
      const box = canvas.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 2);
      width = box.width;
      height = box.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `19px ${family}, Georgia, serif`;
      ctx.textBaseline = "middle";
      words = [];
      const space = ctx.measureText(" ").width;
      for (let r = 0; r * ROW < height + ROW; r++) {
        let x = -((r * 173) % 320);
        for (let m = r * 3; x < width; m++) {
          const msg = MESSAGES[m % MESSAGES.length];
          const hits = findVague(msg);
          let at = 0;
          for (const text of msg.split(" ")) {
            const w = ctx.measureText(text).width;
            const vague = hits.some((h) => h.span[0] < at + text.length && at < h.span[1]);
            words.push({ text, x, y: r * ROW + ROW / 2, w, vague, phase: (words.length * 2.399) % 6.283 });
            x += w + space;
            at += text.length + 1;
          }
          x += 44;
        }
      }
      light = { x: width * 0.78, y: height * 0.32 };
    };

    const draw = (t: number) => {
      const goal = pointer ?? {
        x: width * (0.76 + 0.14 * Math.sin(t / 5200)),
        y: height * (0.36 + 0.2 * Math.cos(t / 4100)),
      };
      light.x += (goal.x - light.x) * 0.12;
      light.y += (goal.y - light.y) * 0.12;
      ctx.clearRect(0, 0, width, height);
      for (const w of words) {
        const d = Math.hypot(w.x + w.w / 2 - light.x, (w.y - light.y) * 1.25);
        const near = Math.max(0, 1 - d / TORCH) ** 1.5;
        if (w.vague) {
          const glow = 0.3 + 0.07 * Math.sin(t / 900 + w.phase) + near * 0.65;
          ctx.fillStyle = `rgba(255,185,56,${glow * 0.16})`;
          ctx.beginPath();
          ctx.roundRect(w.x - 6, w.y - 14, w.w + 12, 28, 5);
          ctx.fill();
          ctx.fillStyle = `rgba(255,185,56,${Math.min(1, glow)})`;
        } else {
          ctx.fillStyle = `rgba(169,174,196,${0.1 + near * 0.6})`;
        }
        ctx.fillText(w.text, w.x, w.y);
      }
    };

    const loop = (t: number) => {
      frame = 0;
      if (!visible) return;
      if (t - last > 30) {
        last = t;
        draw(t);
      }
      frame = requestAnimationFrame(loop);
    };
    const start = () => {
      if (still) draw(0);
      else if (!frame) frame = requestAnimationFrame(loop);
    };

    const move = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const inside = e.clientY >= box.top && e.clientY <= box.bottom;
      pointer = inside ? { x: e.clientX - box.left, y: e.clientY - box.top } : null;
    };
    const resize = new ResizeObserver(() => {
      layout();
      start();
    });
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
    });
    resize.observe(canvas);
    seen.observe(canvas);
    let gone = false;
    document.fonts.ready.then(() => {
      if (gone) return;
      layout();
      start();
    });
    if (!still) window.addEventListener("pointermove", move, { passive: true });
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", move);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}
