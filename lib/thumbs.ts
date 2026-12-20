/*
  Placeholder previews for the work list, drawn in the same signal language as the hero.
  Swap these for real screenshots, covers or video once the projects are in.
*/

export type Thumb = {
  mode: "ridge" | "bars" | "rings" | "dots";
  bg: string;
  fg: string;
  speed: number;
};

export function drawThumb(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, s: Thumb) {
  ctx.fillStyle = s.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = s.fg;
  ctx.fillStyle = s.fg;
  const st = t * s.speed;

  switch (s.mode) {
    // A mirrored waveform, like an audio clip in a DAW.
    case "bars": {
      const n = Math.floor((w - 40) / 5);
      const cy = h / 2;
      for (let i = 0; i < n; i++) {
        const env = Math.sin((Math.PI * i) / n) ** 0.7;
        const a = Math.abs(Math.sin(i * 0.31 + st) * 0.6 + Math.sin(i * 0.97 - st * 1.7) * 0.4);
        const bh = Math.max(1, a * env * h * 0.36);
        ctx.fillRect(20 + i * 5, cy - bh, 2, bh * 2);
      }
      break;
    }

    // Rings that wobble, like a pressed record or a ripple.
    case "rings": {
      const cx = w / 2;
      const cy = h / 2;
      ctx.lineWidth = 1.2;
      for (let r = 8; r < Math.max(w, h) * 0.7; r += 10) {
        ctx.beginPath();
        for (let a = 0; a <= 72; a++) {
          const th = (a / 72) * Math.PI * 2;
          const rr = r + Math.sin(th * 5 + st + r * 0.05) * r * 0.07;
          const x = cx + Math.cos(th) * rr;
          const y = cy + Math.sin(th) * rr;
          if (a) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
      break;
    }

    // A dot grid with a pulse travelling out from the middle.
    case "dots": {
      const g = 14;
      for (let y = g / 2; y < h; y += g) {
        for (let x = g / 2; x < w; x += g) {
          const d = Math.hypot(x - w / 2, y - h / 2);
          const v = 0.5 + 0.5 * Math.sin(d * 0.055 - st * 2.2);
          ctx.beginPath();
          ctx.arc(x, y, 0.6 + v * v * 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    // Stacked traces with occlusion: a small cousin of the hero.
    case "ridge": {
      const lines = 22;
      const gap = h / (lines + 6);
      const ys = new Float32Array(Math.ceil(w / 4) + 1);
      ctx.lineWidth = 1.1;
      for (let i = 0; i < lines; i++) {
        const y0 = gap * 5 + i * gap;
        for (let k = 0; k < ys.length; k++) {
          const x = k * 4;
          const env = Math.exp(-(((x - w / 2) / (w * 0.22)) ** 2));
          const n = Math.sin(x * 0.07 + st * 3 + i * 1.3) * 0.5 + Math.sin(x * 0.15 - st * 4 + i * 0.7) * 0.5;
          ys[k] = y0 - env * gap * (2 + 3 * (n * 0.5 + 0.5));
        }
        ctx.beginPath();
        ctx.moveTo(0, ys[0]);
        for (let k = 1; k < ys.length; k++) ctx.lineTo(k * 4, ys[k]);
        ctx.lineTo(w, y0 + gap);
        ctx.lineTo(0, y0 + gap);
        ctx.closePath();
        ctx.fillStyle = s.bg;
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(0, ys[0]);
        for (let k = 1; k < ys.length; k++) ctx.lineTo(k * 4, ys[k]);
        ctx.stroke();
      }
      break;
    }
  }
}
