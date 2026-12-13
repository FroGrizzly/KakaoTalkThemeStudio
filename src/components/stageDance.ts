// Each figure lasts eight beats. Lanes -2 ... +2 run left to right.
// x and y are offsets from a doll's neutral spot in its 72 × 88 viewBox.
type Figure = 'ripple' | 'wings' | 'swing' | 'bloom' | 'pairs' | 'gather' | 'zigzag' | 'drop' | 'run';

export type SongEra =
  | 'floral-amber'
  | 'ambergris-sea'
  | 'soap-bubble'
  | 'grass-dew'
  | 'berry-pop'
  | 'musk-pulse'
  | 'neon-rush'
  | 'starlight-ost';

export type MotionStyle =
  | 'velvet'
  | 'arcade'
  | 'float'
  | 'nostalgia'
  | 'spark'
  | 'heartbeat'
  | 'rush'
  | 'waltz';

export type BackdropScene =
  | 'pinball-bumpers'
  | 'ocean-hearts'
  | 'sky-trails'
  | 'seafoam-sparkles'
  | 'velvet-pendulum'
  | 'burning-petals'
  | 'soap-bubbles'
  | 'prism-burst'
  | 'cotton-clouds'
  | 'mint-ribbons'
  | 'dew-ripples'
  | 'sunbeam-motes'
  | 'bloom-petals'
  | 'heart-drop'
  | 'sound-echo'
  | 'xo-confetti'
  | 'stage-beams'
  | 'mirror-glint'
  | 'pulse-bokeh'
  | 'gold-shimmer'
  | 'blossom-spiral'
  | 'dot-matrix'
  | 'dragon-ribbons'
  | 'speed-streaks'
  | 'night-highway'
  | 'constellations'
  | 'lantern-fireflies'
  | 'radio-waves'
  | 'aurora-lift'
  | 'magic-stardust';

export type Song = {
  at: number;
  bpm: number;
  title: string;
  era: SongEra;
  concept: string;
  motion: MotionStyle;
  scene: BackdropScene;
  figures: [Figure, Figure, Figure, Figure];
};

export const MEDLEY_DURATION = 585.041179;

export const songs: Song[] = [
  { at: 0.0, bpm: 85, title: 'Pinball', era: 'ambergris-sea', concept: 'SCENEDROME', motion: 'arcade', scene: 'pinball-bumpers', figures: ['ripple', 'zigzag', 'pairs', 'ripple'] },
  { at: 22.588, bpm: 86, title: 'MEME', era: 'musk-pulse', concept: 'PULSE', motion: 'heartbeat', scene: 'dot-matrix', figures: ['zigzag', 'pairs', 'drop', 'swing'] },
  { at: 44.914, bpm: 93, title: 'Love Echo', era: 'berry-pop', concept: 'lip bomb', motion: 'spark', scene: 'sound-echo', figures: ['ripple', 'bloom', 'wings', 'gather'] },
  { at: 65.559, bpm: 94, title: 'Lucky you', era: 'ambergris-sea', concept: 'SCENEDROME', motion: 'arcade', scene: 'seafoam-sparkles', figures: ['swing', 'bloom', 'pairs', 'wings'] },
  { at: 85.985, bpm: 96, title: '백화요란 (Inside Out)', era: 'musk-pulse', concept: 'PULSE', motion: 'heartbeat', scene: 'blossom-spiral', figures: ['bloom', 'gather', 'ripple', 'bloom'] },
  { at: 105.985, bpm: 98, title: 'CRASH', era: 'soap-bubble', concept: 'Glow Up', motion: 'float', scene: 'prism-burst', figures: ['drop', 'zigzag', 'run', 'drop'] },
  { at: 125.576, bpm: 99, title: '고백주파수', era: 'starlight-ost', concept: 'OST', motion: 'waltz', scene: 'radio-waves', figures: ['wings', 'ripple', 'pairs', 'bloom'] },
  { at: 144.97, bpm: 100, title: 'New World', era: 'ambergris-sea', concept: 'SCENEDROME', motion: 'arcade', scene: 'sky-trails', figures: ['pairs', 'wings', 'gather', 'wings'] },
  { at: 164.17, bpm: 100, title: 'Cotton Candy', era: 'soap-bubble', concept: 'Glow Up', motion: 'float', scene: 'cotton-clouds', figures: ['bloom', 'swing', 'ripple', 'wings'] },
  { at: 183.37, bpm: 105, title: 'YoYo', era: 'floral-amber', concept: 'Re:Scene', motion: 'velvet', scene: 'velvet-pendulum', figures: ['swing', 'pairs', 'swing', 'drop'] },
  { at: 201.656, bpm: 106, title: 'Bloom', era: 'berry-pop', concept: 'lip bomb', motion: 'spark', scene: 'bloom-petals', figures: ['gather', 'bloom', 'pairs', 'bloom'] },
  { at: 219.769, bpm: 108, title: 'Finest Thing', era: 'musk-pulse', concept: 'PULSE', motion: 'heartbeat', scene: 'gold-shimmer', figures: ['pairs', 'ripple', 'bloom', 'wings'] },
  { at: 237.547, bpm: 109, title: 'Higher', era: 'starlight-ost', concept: 'OST', motion: 'waltz', scene: 'aurora-lift', figures: ['wings', 'run', 'bloom', 'wings'] },
  { at: 255.162, bpm: 110, title: 'UhUh', era: 'floral-amber', concept: 'Re:Scene', motion: 'velvet', scene: 'burning-petals', figures: ['zigzag', 'swing', 'pairs', 'zigzag'] },
  { at: 272.616, bpm: 110, title: 'Going on', era: 'soap-bubble', concept: 'Glow Up', motion: 'float', scene: 'mint-ribbons', figures: ['run', 'pairs', 'swing', 'run'] },
  { at: 290.071, bpm: 112, title: 'LOVE ATTACK', era: 'ambergris-sea', concept: 'SCENEDROME', motion: 'arcade', scene: 'ocean-hearts', figures: ['gather', 'drop', 'ripple', 'bloom'] },
  { at: 307.214, bpm: 118, title: 'Glow Up', era: 'soap-bubble', concept: 'Glow Up', motion: 'float', scene: 'soap-bubbles', figures: ['swing', 'ripple', 'bloom', 'pairs'] },
  { at: 323.485, bpm: 120, title: 'MVP', era: 'berry-pop', concept: 'lip bomb', motion: 'spark', scene: 'stage-beams', figures: ['run', 'drop', 'zigzag', 'bloom'] },
  { at: 339.485, bpm: 120, title: 'Magic', era: 'starlight-ost', concept: 'OST', motion: 'waltz', scene: 'magic-stardust', figures: ['bloom', 'ripple', 'wings', 'bloom'] },
  { at: 355.485, bpm: 125, title: 'Deja Vu', era: 'grass-dew', concept: 'Dearest', motion: 'nostalgia', scene: 'dew-ripples', figures: ['pairs', 'zigzag', 'pairs', 'swing'] },
  { at: 370.845, bpm: 125, title: 'Hello XO', era: 'berry-pop', concept: 'lip bomb', motion: 'spark', scene: 'xo-confetti', figures: ['zigzag', 'bloom', 'pairs', 'drop'] },
  { at: 386.205, bpm: 134, title: 'Pretty Girl', era: 'berry-pop', concept: 'Special', motion: 'spark', scene: 'mirror-glint', figures: ['swing', 'pairs', 'bloom', 'run'] },
  { at: 400.533, bpm: 135, title: 'Heart Drop', era: 'berry-pop', concept: 'lip bomb', motion: 'spark', scene: 'heart-drop', figures: ['drop', 'gather', 'drop', 'zigzag'] },
  { at: 414.755, bpm: 135, title: 'In my lotion', era: 'soap-bubble', concept: 'Glow Up', motion: 'float', scene: 'soap-bubbles', figures: ['ripple', 'pairs', 'swing', 'bloom'] },
  { at: 428.978, bpm: 150, title: 'Busy Boy', era: 'neon-rush', concept: 'Single', motion: 'rush', scene: 'speed-streaks', figures: ['run', 'zigzag', 'drop', 'run'] },
  { at: 441.778, bpm: 85, title: 'Runaway', era: 'neon-rush', concept: 'Single', motion: 'rush', scene: 'night-highway', figures: ['run', 'ripple', 'run', 'wings'] },
  { at: 464.366, bpm: 78, title: '밤밤밤 (BamBamBam)', era: 'starlight-ost', concept: 'OST', motion: 'waltz', scene: 'lantern-fireflies', figures: ['swing', 'gather', 'ripple', 'wings'] },
  { at: 488.981, bpm: 78, title: 'Counting Star', era: 'starlight-ost', concept: 'OST', motion: 'waltz', scene: 'constellations', figures: ['wings', 'bloom', 'ripple', 'gather'] },
  { at: 513.597, bpm: 78, title: 'Dragon', era: 'musk-pulse', concept: 'PULSE', motion: 'heartbeat', scene: 'dragon-ribbons', figures: ['gather', 'wings', 'drop', 'wings'] },
  { at: 538.212, bpm: 82, title: 'Mood', era: 'grass-dew', concept: 'Dearest', motion: 'nostalgia', scene: 'sunbeam-motes', figures: ['ripple', 'wings', 'gather', 'ripple'] },
  { at: 561.627, bpm: 82, title: 'With', era: 'musk-pulse', concept: 'PULSE', motion: 'heartbeat', scene: 'pulse-bokeh', figures: ['wings', 'pairs', 'gather', 'bloom'] },
];

export interface RhythmFrame {
  /** Genre-shaped beat envelope in [0, 1], 0 at phrase boundaries. */
  pulse: number;
  /** Calm 4-beat breathing wave in [0, 1], 0 at bar boundaries. */
  breath: number;
  /** Gentle 4-beat pendulum sway in [-1, 1], 0 at bar boundaries. */
  sway: number;
  /** Progress across the 32-beat song segment in [0, 1]. */
  phrase: number;
}

function envelopeForMotion(motion: MotionStyle, frac: number): number {
  if (frac <= 0 || frac >= 1) return 0;
  switch (motion) {
    case 'spark':
      // Crisp pop-attack with quick sparkle decay
      return frac < 0.08
        ? Math.sin((frac / 0.08) * (Math.PI / 2))
        : Math.pow(Math.max(0, 1 - (frac - 0.08) / 0.92), 3.1);
    case 'heartbeat': {
      // Intimate lub-dub double peak (primary hit + softer echo at 38% beat)
      const lub =
        frac < 0.12
          ? Math.sin((frac / 0.12) * (Math.PI / 2))
          : Math.pow(Math.max(0, 1 - (frac - 0.12) / 0.55), 2.4);
      const dub =
        frac > 0.28 && frac < 0.85
          ? 0.58 * Math.sin(((frac - 0.28) / 0.57) * Math.PI) ** 2
          : 0;
      return Math.min(1, Math.max(lub, dub));
    }
    case 'float':
      // Weightless, symmetric soap-bubble swell
      return Math.sin(frac * Math.PI) ** 1.4;
    case 'nostalgia':
      // Hushed, soft-edged cinema breath
      return Math.sin(frac * Math.PI) ** 2 * 0.82;
    case 'rush':
      // Tight forward-driving garage kick
      return frac < 0.1
        ? Math.sin((frac / 0.1) * (Math.PI / 2))
        : Math.pow(Math.max(0, 1 - (frac - 0.1) / 0.9), 2.8);
    case 'waltz':
      // Flowing lyrical arc
      return Math.sin(frac * Math.PI) ** 1.15;
    case 'arcade':
      // Bouncy pinball pop-rebound (0 at both frac=0 and frac=1 for seamless beat continuity)
      return Math.abs(Math.sin(frac * Math.PI * 2)) * (1 - frac * 0.55);
    case 'velvet':
    default:
      return frac < 0.16
        ? Math.sin((frac / 0.16) * (Math.PI / 2))
        : Math.pow(Math.max(0, 1 - (frac - 0.16) / 0.84), 2.0);
  }
}

export function rhythmAt(song: Song, time: number): RhythmFrame {
  const beat = Math.min(32, Math.max(0, ((time - song.at) * song.bpm) / 60));
  const frac = beat >= 32 ? 0 : beat % 1;
  const barAngle = (beat % 4) * (Math.PI / 2);
  return {
    pulse: Math.min(1, Math.max(0, envelopeForMotion(song.motion, frac))),
    breath: (1 - Math.cos(barAngle)) / 2,
    sway: Math.sin(barAngle),
    phrase: beat / 32,
  };
}

export interface CharWaveFrame {
  /** Subtle horizontal drift in px (0 at phrase boundaries). */
  x: number;
  /** Subtle vertical lift in px (0 at phrase boundaries). */
  y: number;
  /** Gentle tilt in degrees (0 at phrase boundaries). */
  angle: number;
  /** Slight breathing scale around 1 (1 at phrase boundaries). */
  scale: number;
}

export type RhythmTier = 'title' | 'body' | 'block';

export function charWaveAt(
  song: Song,
  time: number,
  phaseIndex: number,
  tier: RhythmTier = 'title',
): CharWaveFrame {
  const beat = Math.min(32, Math.max(0, ((time - song.at) * song.bpm) / 60));
  const count = beat % 8;
  // Smoothly resolve back to neutral at every 8-beat phrase boundary and loop wrap.
  const weight = Math.sin(Math.min(count, 8 - count, 1) * (Math.PI / 2)) ** 2;
  if (weight < 1e-6) return { x: 0, y: 0, angle: 0, scale: 1 };

  const { pulse } = rhythmAt(song, time);
  const amp = tier === 'title' ? 1 : tier === 'body' ? 0.48 : 0.36;
  const tiltMax = tier === 'title' ? 2.0 : tier === 'body' ? 0.85 : 0.35;
  const scaleMax = tier === 'title' ? 0.032 : tier === 'body' ? 0.012 : 0.004;

  const wavePhase = beat * Math.PI - phaseIndex * 0.45;
  const crest = (1 + Math.sin(wavePhase)) / 2;

  switch (song.motion) {
    case 'arcade': {
      // Crisp pinball bounce: quick upward hop with alternating micro-tilt
      const hop = Math.abs(Math.sin(wavePhase));
      return {
        x: Math.sin(wavePhase * 0.5) * 0.55 * amp * weight,
        y: -hop * (1.35 + pulse * 1.25) * amp * weight,
        angle: Math.sin(wavePhase) * tiltMax * 0.9 * weight,
        scale: 1 + hop * scaleMax * weight,
      };
    }
    case 'float': {
      // Weightless soap-bubble drift: slow gentle vertical & lateral bob
      const slow = beat * Math.PI * 0.5 - phaseIndex * 0.35;
      return {
        x: Math.cos(slow) * 0.9 * amp * weight,
        y: -((1 + Math.sin(slow)) / 2) * (1.4 + pulse * 0.9) * amp * weight,
        angle: Math.sin(slow) * tiltMax * 0.65 * weight,
        scale: 1 + ((1 + Math.sin(slow)) / 2) * scaleMax * 0.95 * weight,
      };
    }
    case 'spark': {
      // Snappy berry-pop beat accent with lively shimmer
      const pop = Math.pow(crest, 1.8);
      return {
        x: 0,
        y: -pop * (1.1 + pulse * 1.5) * amp * weight,
        angle: Math.cos(wavePhase) * tiltMax * weight,
        scale: 1 + (pop * 0.6 + pulse * 0.4) * scaleMax * weight,
      };
    }
    case 'heartbeat': {
      // Deep warm pulse: gentle vertical swell synchronized to lub-dub envelope
      const swell = crest * 0.45 + pulse * 0.55;
      return {
        x: 0,
        y: -swell * 2.1 * amp * weight,
        angle: Math.sin(wavePhase * 0.5) * tiltMax * 0.55 * weight,
        scale: 1 + pulse * scaleMax * weight,
      };
    }
    case 'rush': {
      // Kinetic garage forward sprint: slight horizontal glide + forward slant
      const stride = Math.sin(wavePhase);
      return {
        x: stride * 1.15 * amp * weight,
        y: -Math.max(0, stride) * (1.1 + pulse * 1.2) * amp * weight,
        angle: (0.45 + stride * 0.55) * tiltMax * 0.95 * weight,
        scale: 1 + pulse * scaleMax * 0.75 * weight,
      };
    }
    case 'nostalgia': {
      // Hushed dewy filmic wave: softer amplitude, almost horizontal calm
      const calm = beat * Math.PI * 0.5 - phaseIndex * 0.3;
      return {
        x: 0,
        y: -((1 + Math.sin(calm)) / 2) * (0.9 + pulse * 0.7) * amp * weight,
        angle: Math.cos(calm) * tiltMax * 0.4 * weight,
        scale: 1 + ((1 + Math.sin(calm)) / 2) * scaleMax * 0.55 * weight,
      };
    }
    case 'waltz': {
      // Lyrical 3-beat fairytale arc
      const arc = beat * Math.PI * 0.75 - phaseIndex * 0.38;
      return {
        x: Math.sin(arc) * 0.75 * amp * weight,
        y: -((1 + Math.sin(arc)) / 2) * (1.2 + pulse * 1.1) * amp * weight,
        angle: Math.cos(arc) * tiltMax * 0.85 * weight,
        scale: 1 + ((1 + Math.sin(arc)) / 2) * scaleMax * 0.8 * weight,
      };
    }
    case 'velvet':
    default: {
      // Poised, silky floral-amber sway
      return {
        x: Math.sin(wavePhase * 0.5) * 0.5 * amp * weight,
        y: -crest * (1.15 + pulse * 1.25) * amp * weight,
        angle: Math.cos(wavePhase) * tiltMax * 0.85 * weight,
        scale: 1 + crest * scaleMax * 0.85 * weight,
      };
    }
  }
}

export function currentSong(time: number) {
  return songs.reduce((active, song) => (time >= song.at ? song : active));
}

export function danceAt(song: Song, time: number, lane: number) {
  const beat = Math.min(32, Math.max(0, (time - song.at) * song.bpm / 60));
  const figure = song.figures[Math.min(3, Math.floor(beat / 8))];
  const count = beat % 8;
  const phase = count * Math.PI / 2;
  const sway = Math.sin(phase);
  const alternate = lane % 2 === 0 ? 1 : -1;
  const side = Math.sign(lane);
  const hop = Math.sin(count * Math.PI) ** 2;
  const wave = Math.sin(phase - lane * Math.PI / 3);
  const pulse = (1 - Math.cos(phase)) / 2;
  // Resolve each phrase to the same line, including the end-to-start loop.
  const weight = Math.sin(Math.min(count, 8 - count, 1) * Math.PI / 2) ** 2;
  const move = (x: number, y: number, angle: number) => ({
    x: x * weight,
    y: (y - hop * 2) * weight,
    angle: angle * weight,
  });

  switch (figure) {
    case 'ripple':
      return move(5 * wave, -6 * wave - 3, 19 * wave);
    case 'wings':
      return move(6 * sway, lane * 5 * sway - 3, 12 * sway - lane * 3);
    case 'swing':
      return move(8 * sway, -6 * sway ** 2, -21 * sway);
    case 'bloom':
      return move(lane * (10 * pulse - 7), -6 * pulse * (2 - Math.abs(lane)), side * (28 * pulse - 10));
    case 'pairs': {
      const partner = lane === 0 ? 0 : side * alternate;
      return move(-partner * 6 * pulse, lane === 0 ? -10 * pulse : 2 * sway, -partner * 17 * sway);
    }
    case 'gather':
      return move(-lane * 9 * pulse, -5 * Math.abs(lane) * pulse, -side * 13 * pulse);
    case 'zigzag':
      return move(3 * sway, 7 * alternate * sway - 4, 19 * alternate * sway);
    case 'drop':
      return move(-lane * 5 * pulse, 3 - 14 * Math.sin(phase) ** 4, side * 14 * sway);
    case 'run':
      return move(6 * wave, -9 * Math.max(0, alternate * Math.sin(phase * 2)), 12 * wave + 6 * sway);
  }
}
