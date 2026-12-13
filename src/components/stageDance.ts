// Each figure lasts eight beats. Lanes -2 ... +2 run left to right.
// x and y are offsets from a doll's neutral spot in its 72 × 88 viewBox.
type Figure = 'ripple' | 'wings' | 'swing' | 'bloom' | 'pairs' | 'gather' | 'zigzag' | 'drop' | 'run';
export type SongMood = 'honey' | 'sage' | 'blush' | 'amber';
export type Song = { at: number; bpm: number; title: string; mood: SongMood; figures: [Figure, Figure, Figure, Figure] };

export const MEDLEY_DURATION = 585.041179;

export const songs: Song[] = [
  { at: 0.0, bpm: 85, title: 'Pinball', mood: 'honey', figures: ['ripple', 'zigzag', 'pairs', 'ripple'] },
  { at: 22.588, bpm: 86, title: 'MEME', mood: 'amber', figures: ['zigzag', 'pairs', 'drop', 'swing'] },
  { at: 44.914, bpm: 93, title: 'Love Echo', mood: 'blush', figures: ['ripple', 'bloom', 'wings', 'gather'] },
  { at: 65.559, bpm: 94, title: 'Lucky you', mood: 'sage', figures: ['swing', 'bloom', 'pairs', 'wings'] },
  { at: 85.985, bpm: 96, title: '백화요란 (Inside Out)', mood: 'blush', figures: ['bloom', 'gather', 'ripple', 'bloom'] },
  { at: 105.985, bpm: 98, title: 'CRASH', mood: 'amber', figures: ['drop', 'zigzag', 'run', 'drop'] },
  { at: 125.576, bpm: 99, title: '고백주파수', mood: 'blush', figures: ['wings', 'ripple', 'pairs', 'bloom'] },
  { at: 144.97, bpm: 100, title: 'New World', mood: 'sage', figures: ['pairs', 'wings', 'gather', 'wings'] },
  { at: 164.17, bpm: 100, title: 'Cotton Candy', mood: 'honey', figures: ['bloom', 'swing', 'ripple', 'wings'] },
  { at: 183.37, bpm: 105, title: 'YoYo', mood: 'amber', figures: ['swing', 'pairs', 'swing', 'drop'] },
  { at: 201.656, bpm: 106, title: 'Bloom', mood: 'blush', figures: ['gather', 'bloom', 'pairs', 'bloom'] },
  { at: 219.769, bpm: 108, title: 'Finest Thing', mood: 'honey', figures: ['pairs', 'ripple', 'bloom', 'wings'] },
  { at: 237.547, bpm: 109, title: 'Higher', mood: 'sage', figures: ['wings', 'run', 'bloom', 'wings'] },
  { at: 255.162, bpm: 110, title: 'UhUh', mood: 'honey', figures: ['zigzag', 'swing', 'pairs', 'zigzag'] },
  { at: 272.616, bpm: 110, title: 'Going on', mood: 'sage', figures: ['run', 'pairs', 'swing', 'run'] },
  { at: 290.071, bpm: 112, title: 'LOVE ATTACK', mood: 'blush', figures: ['gather', 'drop', 'ripple', 'bloom'] },
  { at: 307.214, bpm: 118, title: 'Glow Up', mood: 'amber', figures: ['swing', 'ripple', 'bloom', 'pairs'] },
  { at: 323.485, bpm: 120, title: 'MVP', mood: 'honey', figures: ['run', 'drop', 'zigzag', 'bloom'] },
  { at: 339.485, bpm: 120, title: 'Magic', mood: 'blush', figures: ['bloom', 'ripple', 'wings', 'bloom'] },
  { at: 355.485, bpm: 125, title: 'Deja Vu', mood: 'sage', figures: ['pairs', 'zigzag', 'pairs', 'swing'] },
  { at: 370.845, bpm: 125, title: 'Hello XO', mood: 'amber', figures: ['zigzag', 'bloom', 'pairs', 'drop'] },
  { at: 386.205, bpm: 134, title: 'Pretty Girl', mood: 'blush', figures: ['swing', 'pairs', 'bloom', 'run'] },
  { at: 400.533, bpm: 135, title: 'Heart Drop', mood: 'blush', figures: ['drop', 'gather', 'drop', 'zigzag'] },
  { at: 414.755, bpm: 135, title: 'In my lotion', mood: 'honey', figures: ['ripple', 'pairs', 'swing', 'bloom'] },
  { at: 428.978, bpm: 150, title: 'Busy Boy', mood: 'amber', figures: ['run', 'zigzag', 'drop', 'run'] },
  { at: 441.778, bpm: 85, title: 'Runaway', mood: 'sage', figures: ['run', 'ripple', 'run', 'wings'] },
  { at: 464.366, bpm: 78, title: '밤밤밤 (BamBamBam)', mood: 'blush', figures: ['swing', 'gather', 'ripple', 'wings'] },
  { at: 488.981, bpm: 78, title: 'Counting Star', mood: 'amber', figures: ['wings', 'bloom', 'ripple', 'gather'] },
  { at: 513.597, bpm: 78, title: 'Dragon', mood: 'sage', figures: ['gather', 'wings', 'drop', 'wings'] },
  { at: 538.212, bpm: 82, title: 'Mood', mood: 'blush', figures: ['ripple', 'wings', 'gather', 'ripple'] },
  { at: 561.627, bpm: 82, title: 'With', mood: 'honey', figures: ['wings', 'pairs', 'gather', 'bloom'] },
];

export interface RhythmFrame {
  /** Smooth beat envelope in [0, 1]: soft attack, gentle decay, 0 at phrase boundaries. */
  pulse: number;
  /** Calm 4-beat breathing wave in [0, 1], 0 at bar boundaries. */
  breath: number;
  /** Gentle 4-beat pendulum sway in [-1, 1], 0 at bar boundaries. */
  sway: number;
  /** Progress across the 32-beat song segment in [0, 1]. */
  phrase: number;
}

export function rhythmAt(song: Song, time: number): RhythmFrame {
  const beat = Math.min(32, Math.max(0, ((time - song.at) * song.bpm) / 60));
  const frac = beat >= 32 ? 0 : beat % 1;
  const attack = 0.14;
  const pulse =
    frac === 0
      ? 0
      : frac < attack
        ? Math.sin((frac / attack) * (Math.PI / 2))
        : Math.pow(Math.max(0, 1 - (frac - attack) / (1 - attack)), 2.2);
  const barAngle = (beat % 4) * (Math.PI / 2);
  return {
    pulse,
    breath: (1 - Math.cos(barAngle)) / 2,
    sway: Math.sin(barAngle),
    phrase: beat / 32,
  };
}

export function currentSong(time: number) {
  return songs.reduce((active, song) => time >= song.at ? song : active);
}

export interface CharWaveFrame {
  /** Subtle vertical lift in px (<= 0 at crest, 0 at phrase boundaries). */
  y: number;
  /** Gentle tilt in degrees (0 at phrase boundaries). */
  angle: number;
  /** Slight breathing scale around 1 (1 at phrase boundaries). */
  scale: number;
}

export function charWaveAt(song: Song, time: number, index: number): CharWaveFrame {
  const beat = Math.min(32, Math.max(0, ((time - song.at) * song.bpm) / 60));
  const count = beat % 8;
  // Smoothly resolve back to neutral at every 8-beat phrase boundary and loop wrap.
  const weight = Math.sin(Math.min(count, 8 - count, 1) * (Math.PI / 2)) ** 2;
  if (weight < 1e-6) return { y: 0, angle: 0, scale: 1 };
  const { pulse } = rhythmAt(song, time);
  const wavePhase = beat * Math.PI - index * 0.45;
  const crest = (1 + Math.sin(wavePhase)) / 2;
  return {
    y: -crest * (1.2 + pulse * 1.4) * weight,
    angle: Math.cos(wavePhase) * 2.0 * weight,
    scale: 1 + crest * 0.032 * weight,
  };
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
