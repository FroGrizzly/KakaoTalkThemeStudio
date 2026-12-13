import type { RhythmFrame, Song, SongEra } from './stageDance';

type Rgb = readonly [number, number, number];

interface EraPalette {
  primary: Rgb;
  secondary: Rgb;
  highlight: Rgb;
}

const ERA_PALETTES: Record<SongEra, EraPalette> = {
  'floral-amber': { primary: [162, 66, 76], secondary: [234, 156, 122], highlight: [248, 212, 184] },
  'ambergris-sea': { primary: [42, 122, 146], secondary: [126, 198, 218], highlight: [188, 232, 244] },
  'soap-bubble': { primary: [60, 132, 118], secondary: [174, 222, 210], highlight: [206, 184, 236] },
  'grass-dew': { primary: [56, 114, 72], secondary: [156, 202, 144], highlight: [228, 206, 138] },
  'berry-pop': { primary: [184, 56, 102], secondary: [244, 150, 174], highlight: [250, 198, 142] },
  'musk-pulse': { primary: [154, 96, 42], secondary: [244, 200, 124], highlight: [216, 146, 98] },
  'neon-rush': { primary: [68, 88, 168], secondary: [142, 166, 238], highlight: [242, 156, 182] },
  'starlight-ost': { primary: [112, 78, 156], secondary: [198, 176, 238], highlight: [248, 218, 148] },
};

const TWO_PI = Math.PI * 2;

function rgba(rgb: Rgb, a: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a.toFixed(3)})`;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, r * 0.35);
  ctx.bezierCurveTo(-r, -r * 0.45, -r * 0.6, -r * 1.15, 0, -r * 0.45);
  ctx.bezierCurveTo(r * 0.6, -r * 1.15, r, -r * 0.45, 0, r * 0.35);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStar4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.28;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPetal(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.72, -r * 0.15, 0, r);
  ctx.quadraticCurveTo(-r * 0.72, -r * 0.15, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  pal: EraPalette,
  alpha: number,
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TWO_PI);
  ctx.fillStyle = rgba(pal.secondary, alpha * 0.32);
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = rgba(pal.primary, alpha * 0.65);
  ctx.stroke();

  // Iridescent specular arc
  ctx.beginPath();
  ctx.arc(x, y, r * 0.72, -Math.PI * 0.85, -Math.PI * 0.35);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = rgba(pal.highlight, alpha * 1.15);
  ctx.stroke();
}

function drawSineRibbon(
  ctx: CanvasRenderingContext2D,
  w: number,
  baseY: number,
  amp: number,
  freq: number,
  phase: number,
  lineWidth: number,
  color: string,
) {
  ctx.beginPath();
  const steps = 28;
  for (let s = 0; s <= steps; s++) {
    const u = s / steps;
    const x = u * w;
    const y = baseY + Math.sin(u * freq * TWO_PI + phase) * amp;
    if (s === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.lineWidth = lineWidth;
  ctx.strokeStyle = color;
  ctx.stroke();
}

/**
 * Pure, zero-allocation procedural Canvas 2D backdrop renderer tailored per RESCENE song.
 * Runs inside BackgroundMusic's single rAF loop (excluded from Studio preview and reduced-motion).
 */
export function drawSongBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  song: Song,
  time: number,
  rhythm: RhythmFrame,
) {
  ctx.clearRect(0, 0, w, h);
  if (w <= 0 || h <= 0) return;

  const beat = Math.min(32, Math.max(0, ((time - song.at) * song.bpm) / 60));
  const fade = Math.min(1, beat / 1.4, Math.max(0, 32 - beat) / 1.4);
  if (fade <= 0.005) return;

  const pal = ERA_PALETTES[song.era];
  const { pulse, breath, sway } = rhythm;
  const minDim = Math.min(w, h);
  const compact = w < 640;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (song.scene) {
    case 'pinball-bumpers': {
      // Expanding arcade bumper rings + bouncing pinball spheres
      const count = compact ? 5 : 7;
      for (let i = 0; i < count; i++) {
        const cx = (0.12 + hash(i * 3 + 1) * 0.76) * w;
        const cy = (0.14 + hash(i * 3 + 2) * 0.72) * h;
        const local = (beat * 0.5 + i * 0.37) % 1;
        const r = (18 + local * minDim * 0.14) * (1 + pulse * 0.12);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TWO_PI);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = rgba(i % 2 ? pal.primary : pal.secondary, (1 - local) * 0.24 * fade);
        ctx.stroke();
        // Bouncing pinball orb
        const bx = cx + Math.cos(beat * 0.9 + i * 2.1) * (36 + pulse * 18);
        const by = cy + Math.sin(beat * 1.1 + i * 1.7) * (28 + pulse * 14);
        ctx.beginPath();
        ctx.arc(bx, by, 4.5 + pulse * 2.5, 0, TWO_PI);
        ctx.fillStyle = rgba(pal.primary, 0.22 * fade);
        ctx.fill();
      }
      break;
    }

    case 'ocean-hearts': {
      // Gentle coastal wave ribbons + rising translucent hearts
      for (let r = 0; r < 3; r++) {
        drawSineRibbon(
          ctx,
          w,
          h * (0.24 + r * 0.28),
          14 + pulse * 10,
          1.4 + r * 0.3,
          beat * 0.65 + r * 1.8,
          2.2,
          rgba(r % 2 ? pal.secondary : pal.primary, (0.11 + breath * 0.06) * fade),
        );
      }
      const n = compact ? 10 : 16;
      for (let i = 0; i < n; i++) {
        const u = (hash(i + 11) + beat * (0.018 + hash(i + 3) * 0.012)) % 1;
        const x = hash(i * 5 + 2) * w + Math.sin(beat * 0.7 + i) * 18;
        const y = h * (1.06 - u * 1.12);
        ctx.fillStyle = rgba(i % 2 ? pal.primary : pal.secondary, Math.sin(u * Math.PI) * 0.22 * fade);
        drawHeart(ctx, x, y, (7 + hash(i + 7) * 7) * (1 + pulse * 0.16), Math.sin(beat + i) * 0.28);
      }
      break;
    }

    case 'sky-trails': {
      // Gliding sunlit vapor arcs across the sky
      const n = compact ? 5 : 8;
      for (let i = 0; i < n; i++) {
        const prog = (hash(i + 4) + beat * (0.025 + hash(i + 9) * 0.015)) % 1;
        const x = -80 + prog * (w + 160);
        const y = (0.15 + hash(i * 7 + 1) * 0.7) * h - Math.sin(prog * Math.PI) * 38;
        const len = 70 + pulse * 40;
        const g = ctx.createLinearGradient(x - len, y + 14, x, y);
        g.addColorStop(0, rgba(pal.secondary, 0));
        g.addColorStop(1, rgba(pal.primary, 0.22 * fade));
        ctx.beginPath();
        ctx.moveTo(x - len, y + 14);
        ctx.lineTo(x, y);
        ctx.lineWidth = 2;
        ctx.strokeStyle = g;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 2.8 + pulse * 1.4, 0, TWO_PI);
        ctx.fillStyle = rgba(pal.primary, 0.28 * fade);
        ctx.fill();
      }
      break;
    }

    case 'seafoam-sparkles':
    case 'mirror-glint': {
      // Twinkling 4-point sparkles synced to the pop/arcade beat
      const n = compact ? 14 : 24;
      for (let i = 0; i < n; i++) {
        const x = hash(i * 3 + 1) * w + sway * (8 + hash(i) * 12);
        const y = hash(i * 3 + 2) * h + Math.sin(beat * 0.5 + i) * 8;
        const twinkle = Math.max(0, Math.sin(beat * 1.4 + i * 1.9));
        const rad = (5 + hash(i + 5) * 9) * (0.45 + twinkle * 0.55 + pulse * 0.25);
        ctx.fillStyle = rgba(i % 3 === 0 ? pal.primary : i % 3 === 1 ? pal.secondary : pal.highlight, (0.1 + twinkle * 0.2) * fade);
        drawStar4(ctx, x, y, rad, beat * 0.25 + i);
      }
      break;
    }

    case 'velvet-pendulum': {
      // Sweeping silky pendulum arcs from top edge + warm floating embers
      const cx = w * 0.5;
      for (let i = 0; i < 4; i++) {
        const rad = minDim * (0.28 + i * 0.14);
        const sweep = sway * (0.22 + i * 0.04);
        ctx.beginPath();
        ctx.arc(cx, -rad * 0.25, rad, Math.PI * 0.32 + sweep, Math.PI * 0.68 + sweep);
        ctx.lineWidth = 1.6 + pulse * 1.1;
        ctx.strokeStyle = rgba(i % 2 ? pal.primary : pal.secondary, (0.12 + pulse * 0.09) * fade);
        ctx.stroke();
      }
      const n = compact ? 10 : 16;
      for (let i = 0; i < n; i++) {
        const u = (hash(i + 2) + beat * 0.014) % 1;
        const x = hash(i * 4 + 3) * w + sway * 16;
        const y = h * (1.05 - u * 1.1);
        ctx.beginPath();
        ctx.arc(x, y, 2.5 + hash(i) * 3.5, 0, TWO_PI);
        ctx.fillStyle = rgba(pal.secondary, Math.sin(u * Math.PI) * 0.25 * fade);
        ctx.fill();
      }
      break;
    }

    case 'burning-petals':
    case 'bloom-petals':
    case 'blossom-spiral': {
      // Drifting organic blossom petals with gentle spiral/upward lift
      const spiral = song.scene === 'blossom-spiral';
      const n = compact ? 14 : 24;
      for (let i = 0; i < n; i++) {
        let x: number;
        let y: number;
        let a: number;
        if (spiral) {
          const ang = beat * 0.22 + i * (TWO_PI / n) + hash(i) * 0.5;
          const dist = minDim * (0.14 + ((hash(i + 3) + beat * 0.015) % 0.55));
          x = w * 0.5 + Math.cos(ang) * dist * 1.35;
          y = h * 0.5 + Math.sin(ang) * dist;
          a = 0.22;
        } else {
          const u = (hash(i + 6) + beat * (0.016 + hash(i + 1) * 0.01)) % 1;
          const dir = song.scene === 'burning-petals' ? 1 - u : u;
          x = hash(i * 5 + 1) * w + Math.sin(beat * 0.65 + i * 1.3) * 26;
          y = h * (-0.06 + dir * 1.12);
          a = Math.sin(u * Math.PI) * 0.24;
        }
        ctx.fillStyle = rgba(i % 2 ? pal.primary : pal.secondary, a * fade);
        drawPetal(ctx, x, y, (7 + hash(i + 8) * 7) * (1 + pulse * 0.14), beat * 0.4 + i * 1.2);
      }
      break;
    }

    case 'soap-bubbles': {
      // Translucent iridescent soap bubbles floating buoyantly upward
      const n = compact ? 11 : 18;
      for (let i = 0; i < n; i++) {
        const u = (hash(i + 9) + beat * (0.014 + hash(i + 2) * 0.012)) % 1;
        const x = hash(i * 3 + 4) * w + Math.sin(beat * 0.45 + i * 1.7) * 22;
        const y = h * (1.08 - u * 1.16);
        const r = (12 + hash(i + 5) * 22) * (1 + pulse * 0.08);
        drawBubble(ctx, x, y, r, pal, Math.sin(u * Math.PI) * 0.26 * fade);
      }
      break;
    }

    case 'prism-burst': {
      // Crisp radiating crystalline polygon/ring bursts on beats
      const count = compact ? 4 : 6;
      for (let i = 0; i < count; i++) {
        const cx = (0.16 + hash(i * 4 + 2) * 0.68) * w;
        const cy = (0.18 + hash(i * 4 + 5) * 0.64) * h;
        const local = (beat * 0.45 + i * 0.29) % 1;
        const r = 16 + local * minDim * 0.22;
        const sides = 6;
        ctx.beginPath();
        for (let s = 0; s <= sides; s++) {
          const ang = (s / sides) * TWO_PI + beat * 0.15 + i;
          const px = cx + Math.cos(ang) * r;
          const py = cy + Math.sin(ang) * r;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = rgba(i % 2 ? pal.highlight : pal.primary, (1 - local) * 0.26 * fade);
        ctx.stroke();
      }
      break;
    }

    case 'cotton-clouds': {
      // Soft layered pastel cotton-candy puffs drifting slowly
      const n = compact ? 7 : 11;
      for (let i = 0; i < n; i++) {
        const u = (hash(i + 3) + beat * (0.008 + hash(i + 7) * 0.006)) % 1;
        const x = -120 + u * (w + 240);
        const y = (0.14 + hash(i * 5 + 2) * 0.72) * h + Math.sin(beat * 0.3 + i) * 10;
        const r = (44 + hash(i + 1) * 46) * (1 + breath * 0.08);
        const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
        g.addColorStop(0, rgba(i % 2 ? pal.secondary : pal.highlight, 0.18 * fade));
        g.addColorStop(1, rgba(pal.secondary, 0));
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TWO_PI);
        ctx.fillStyle = g;
        ctx.fill();
      }
      break;
    }

    case 'mint-ribbons':
    case 'aurora-lift':
    case 'dragon-ribbons': {
      // Flowing multi-layered silk/aurora/dragon light ribbons
      const layers = compact ? 4 : 6;
      const verticalLift = song.scene === 'aurora-lift' ? -breath * 24 : 0;
      const ampScale = song.scene === 'dragon-ribbons' ? 32 : 20;
      for (let i = 0; i < layers; i++) {
        const baseY = h * (0.16 + (i / (layers - 1)) * 0.68) + verticalLift;
        drawSineRibbon(
          ctx,
          w,
          baseY,
          ampScale + pulse * 14,
          1.1 + i * 0.22,
          beat * (0.45 + i * 0.08) + i * 1.1,
          song.scene === 'aurora-lift' ? 18 : 2.6 + pulse * 1.4,
          rgba(
            i % 3 === 0 ? pal.primary : i % 3 === 1 ? pal.secondary : pal.highlight,
            (song.scene === 'aurora-lift' ? 0.075 : 0.15 + pulse * 0.06) * fade,
          ),
        );
      }
      break;
    }

    case 'dew-ripples': {
      // Rain-kissed window streaks + soft expanding water ripples
      const drops = compact ? 8 : 13;
      for (let i = 0; i < drops; i++) {
        const local = (beat * 0.35 + hash(i + 4)) % 1;
        const cx = (0.1 + hash(i * 3 + 1) * 0.8) * w;
        const cy = (0.12 + hash(i * 3 + 2) * 0.76) * h;
        const r = 8 + local * 56;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, TWO_PI);
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = rgba(i % 2 ? pal.primary : pal.secondary, (1 - local) * 0.22 * fade);
        ctx.stroke();
      }
      break;
    }

    case 'sunbeam-motes': {
      // Soft diagonal golden-hour shafts + drifting dust motes
      const shafts = compact ? 3 : 5;
      for (let i = 0; i < shafts; i++) {
        const x = w * (0.12 + i * 0.2) + sway * 18;
        const sw = 65 + breath * 26;
        const g = ctx.createLinearGradient(x, 0, x - 140, h);
        g.addColorStop(0, rgba(pal.highlight, (0.11 + breath * 0.05) * fade));
        g.addColorStop(1, rgba(pal.highlight, 0));
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + sw, 0);
        ctx.lineTo(x + sw - 160, h);
        ctx.lineTo(x - 160, h);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
      }
      const motes = compact ? 12 : 20;
      for (let i = 0; i < motes; i++) {
        const x = hash(i * 3 + 1) * w + Math.sin(beat * 0.35 + i) * 16;
        const y = ((hash(i * 3 + 2) + beat * 0.008) % 1) * h;
        ctx.beginPath();
        ctx.arc(x, y, 2 + hash(i) * 2.8, 0, TWO_PI);
        ctx.fillStyle = rgba(pal.primary, (0.14 + breath * 0.08) * fade);
        ctx.fill();
      }
      break;
    }

    case 'heart-drop': {
      // Falling glossy hearts + beat-synced star burst rings
      const n = compact ? 12 : 18;
      for (let i = 0; i < n; i++) {
        const u = (hash(i + 5) + beat * (0.024 + hash(i + 1) * 0.014)) % 1;
        const x = hash(i * 4 + 2) * w + Math.sin(beat * 0.8 + i) * 14;
        const y = h * (-0.08 + u * 1.16);
        const r = (7 + hash(i + 3) * 8) * (1 + pulse * 0.22);
        ctx.fillStyle = rgba(i % 2 ? pal.primary : pal.secondary, Math.sin(u * Math.PI) * 0.25 * fade);
        drawHeart(ctx, x, y, r, Math.sin(beat * 0.7 + i) * 0.32);
      }
      break;
    }

    case 'sound-echo':
    case 'pulse-bokeh': {
      // Concentric acoustic / heartbeat pulse rings + soft glowing bokeh
      const emitters = song.scene === 'sound-echo' ? 2 : 1;
      for (let e = 0; e < emitters; e++) {
        const cx = emitters === 2 ? w * (e === 0 ? 0.22 : 0.78) : w * 0.5;
        const cy = emitters === 2 ? h * (e === 0 ? 0.34 : 0.66) : h * 0.5;
        for (let k = 0; k < 4; k++) {
          const local = (beat * 0.35 + k * 0.25 + e * 0.12) % 1;
          const r = 24 + local * minDim * 0.45;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, TWO_PI);
          ctx.lineWidth = 1.6 + pulse * 1.4;
          ctx.strokeStyle = rgba(k % 2 ? pal.primary : pal.secondary, (1 - local) * (0.18 + pulse * 0.1) * fade);
          ctx.stroke();
        }
      }
      if (song.scene === 'pulse-bokeh') {
        const n = compact ? 10 : 16;
        for (let i = 0; i < n; i++) {
          const x = hash(i * 3 + 2) * w + sway * 10;
          const y = hash(i * 3 + 4) * h + Math.sin(beat * 0.4 + i) * 10;
          const r = (14 + hash(i + 6) * 26) * (1 + pulse * 0.12);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, TWO_PI);
          ctx.fillStyle = rgba(i % 2 ? pal.secondary : pal.highlight, (0.07 + pulse * 0.05) * fade);
          ctx.fill();
        }
      }
      break;
    }

    case 'xo-confetti': {
      // Playful hand-drawn X and O pop motifs drifting gently
      const n = compact ? 12 : 20;
      for (let i = 0; i < n; i++) {
        const u = (hash(i + 7) + beat * (0.016 + hash(i) * 0.01)) % 1;
        const x = hash(i * 5 + 3) * w + Math.sin(beat * 0.6 + i) * 16;
        const y = h * (1.06 - u * 1.12);
        const s = (6 + hash(i + 2) * 6) * (1 + pulse * 0.16);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(beat * 0.35 + i);
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgba(i % 2 ? pal.primary : pal.secondary, Math.sin(u * Math.PI) * 0.25 * fade);
        if (i % 2 === 0) {
          ctx.beginPath();
          ctx.arc(0, 0, s, 0, TWO_PI);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(-s * 0.75, -s * 0.75);
          ctx.lineTo(s * 0.75, s * 0.75);
          ctx.moveTo(s * 0.75, -s * 0.75);
          ctx.lineTo(-s * 0.75, s * 0.75);
          ctx.stroke();
        }
        ctx.restore();
      }
      break;
    }

    case 'stage-beams': {
      // Subtle angled concert spotlight beams sweeping from top corners + star glints
      const beams = compact ? 3 : 4;
      for (let i = 0; i < beams; i++) {
        const ox = i % 2 === 0 ? w * 0.15 : w * 0.85;
        const targetX = w * (0.2 + i * 0.2) + sway * 95 * (i % 2 === 0 ? 1 : -1);
        const g = ctx.createLinearGradient(ox, 0, targetX, h);
        g.addColorStop(0, rgba(i % 2 ? pal.highlight : pal.secondary, (0.14 + pulse * 0.07) * fade));
        g.addColorStop(1, rgba(pal.secondary, 0));
        ctx.beginPath();
        ctx.moveTo(ox - 18, 0);
        ctx.lineTo(ox + 18, 0);
        ctx.lineTo(targetX + 120, h);
        ctx.lineTo(targetX - 120, h);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
      }
      for (let i = 0; i < 10; i++) {
        const x = hash(i * 3 + 1) * w;
        const y = hash(i * 3 + 2) * h;
        ctx.fillStyle = rgba(pal.primary, (0.12 + pulse * 0.12) * fade);
        drawStar4(ctx, x, y, 5 + pulse * 4, i);
      }
      break;
    }

    case 'gold-shimmer':
    case 'magic-stardust': {
      // Fine champagne stardust rain or fairytale spiral dust
      const n = compact ? 20 : 34;
      for (let i = 0; i < n; i++) {
        let x: number;
        let y: number;
        if (song.scene === 'magic-stardust') {
          const ang = beat * 0.35 + i * 0.42;
          const rad = minDim * (0.1 + ((i / n + beat * 0.015) % 0.55));
          x = w * 0.5 + Math.cos(ang) * rad * 1.4;
          y = h * 0.5 + Math.sin(ang) * rad;
        } else {
          const u = (hash(i + 2) + beat * (0.012 + hash(i + 5) * 0.01)) % 1;
          x = hash(i * 3 + 1) * w + Math.sin(beat * 0.5 + i) * 10;
          y = u * h;
        }
        const rad = (2.2 + hash(i + 9) * 3.8) * (1 + pulse * 0.35);
        ctx.fillStyle = rgba(i % 2 ? pal.highlight : pal.primary, (0.14 + pulse * 0.14) * fade);
        if (i % 4 === 0) drawStar4(ctx, x, y, rad * 1.9, beat * 0.4 + i);
        else {
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, TWO_PI);
          ctx.fill();
        }
      }
      break;
    }

    case 'dot-matrix': {
      // Rhythmic geometric wave grid
      const cols = compact ? 6 : 11;
      const rows = compact ? 5 : 6;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = ((c + 0.5) / cols) * w;
          const y = ((r + 0.5) / rows) * h;
          const wave = (1 + Math.sin(beat * Math.PI * 0.6 - c * 0.55 - r * 0.4)) / 2;
          const rad = 2.2 + wave * (3.8 + pulse * 2.4);
          ctx.beginPath();
          ctx.arc(x, y, rad, 0, TWO_PI);
          ctx.fillStyle = rgba((r + c) % 2 ? pal.primary : pal.secondary, (0.06 + wave * 0.12) * fade);
          ctx.fill();
        }
      }
      break;
    }

    case 'speed-streaks':
    case 'night-highway': {
      // Kinetic twilight streaks rushing forward across the canvas
      const n = compact ? 10 : 18;
      const slope = song.scene === 'speed-streaks' ? -0.22 : 0;
      for (let i = 0; i < n; i++) {
        const speed = song.scene === 'speed-streaks' ? 0.07 : 0.045;
        const u = (hash(i + 3) + beat * (speed + hash(i + 7) * 0.03)) % 1;
        const len = 70 + hash(i + 1) * 110 + pulse * 55;
        const x = -len + u * (w + len * 2);
        const y = (0.08 + hash(i * 4 + 2) * 0.84) * h;
        const g = ctx.createLinearGradient(x, y, x + len, y + len * slope);
        g.addColorStop(0, rgba(pal.secondary, 0));
        g.addColorStop(1, rgba(i % 3 === 0 ? pal.highlight : pal.primary, (0.16 + pulse * 0.12) * fade));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y + len * slope);
        ctx.lineWidth = 1.8 + hash(i) * 1.8;
        ctx.strokeStyle = g;
        ctx.stroke();
      }
      break;
    }

    case 'constellations': {
      // Starry twilight constellation lines + twinkling stars + slow shooting star
      const n = compact ? 11 : 17;
      let prevX = 0;
      let prevY = 0;
      for (let i = 0; i < n; i++) {
        const x = (0.08 + hash(i * 3 + 1) * 0.84) * w;
        const y = (0.1 + hash(i * 3 + 2) * 0.78) * h;
        const tw = 0.5 + 0.5 * Math.sin(beat * 0.9 + i * 1.7);
        if (i > 0 && i % 4 !== 0) {
          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(x, y);
          ctx.lineWidth = 1;
          ctx.strokeStyle = rgba(pal.primary, 0.1 * fade);
          ctx.stroke();
        }
        ctx.fillStyle = rgba(i % 3 === 0 ? pal.highlight : pal.primary, (0.14 + tw * 0.18) * fade);
        drawStar4(ctx, x, y, 3.5 + tw * 4 + pulse * 2, i);
        prevX = x;
        prevY = y;
      }
      // Periodic gentle shooting star
      const shoot = (beat * 0.25) % 1;
      if (shoot < 0.35) {
        const p = shoot / 0.35;
        const sx = w * (0.2 + p * 0.55);
        const sy = h * (0.12 + p * 0.24);
        const g = ctx.createLinearGradient(sx - 90, sy - 38, sx, sy);
        g.addColorStop(0, rgba(pal.highlight, 0));
        g.addColorStop(1, rgba(pal.highlight, Math.sin(p * Math.PI) * 0.32 * fade));
        ctx.beginPath();
        ctx.moveTo(sx - 90, sy - 38);
        ctx.lineTo(sx, sy);
        ctx.lineWidth = 2;
        ctx.strokeStyle = g;
        ctx.stroke();
      }
      break;
    }

    case 'lantern-fireflies': {
      // Warm moonlit lanterns rising + twinkling firefly dots
      const lanterns = compact ? 6 : 10;
      for (let i = 0; i < lanterns; i++) {
        const u = (hash(i + 4) + beat * (0.01 + hash(i) * 0.006)) % 1;
        const x = hash(i * 4 + 1) * w + Math.sin(beat * 0.4 + i) * 18;
        const y = h * (1.08 - u * 1.16);
        const r = 14 + hash(i + 3) * 12;
        const g = ctx.createRadialGradient(x, y, 2, x, y, r * 2.1);
        g.addColorStop(0, rgba(pal.highlight, Math.sin(u * Math.PI) * (0.22 + pulse * 0.08) * fade));
        g.addColorStop(1, rgba(pal.highlight, 0));
        ctx.beginPath();
        ctx.arc(x, y, r * 2.1, 0, TWO_PI);
        ctx.fillStyle = g;
        ctx.fill();
      }
      break;
    }

    case 'radio-waves': {
      // Glowing multi-harmonic FM radio frequency sine waves oscillating with beat
      for (let k = 0; k < 3; k++) {
        drawSineRibbon(
          ctx,
          w,
          h * 0.5 + (k - 1) * 46,
          (14 + pulse * 22) * (1 - k * 0.16),
          2.2 + k * 0.7,
          beat * (0.9 + k * 0.25) + k,
          1.8 + (k === 1 ? pulse * 1.2 : 0),
          rgba(k === 1 ? pal.primary : pal.secondary, (0.14 + pulse * 0.1) * fade),
        );
      }
      break;
    }
  }

  ctx.restore();
}
