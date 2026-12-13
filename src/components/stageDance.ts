// Each figure lasts eight beats. Lanes -2 ... +2 run left to right.
// x and y are offsets from a doll's neutral spot in its 72 × 88 viewBox.
type Figure = 'ripple' | 'wings' | 'swing' | 'bloom' | 'pairs' | 'gather' | 'zigzag' | 'drop' | 'run';
export type SongMood = 'honey' | 'sage' | 'blush' | 'amber';
export type Song = { at: number; bpm: number; title: string; mood: SongMood; figures: [Figure, Figure, Figure, Figure] };

export const songs: Song[] = [
  { at: 0, bpm: 85, title: 'Pinball', mood: 'honey', figures: ['ripple', 'zigzag', 'pairs', 'ripple'] },
  { at: 22.588, bpm: 100, title: 'New World', mood: 'sage', figures: ['pairs', 'wings', 'gather', 'wings'] },
  { at: 41.788, bpm: 105, title: 'YoYo', mood: 'amber', figures: ['swing', 'pairs', 'swing', 'drop'] },
  { at: 60.074, bpm: 106, title: 'Bloom', mood: 'blush', figures: ['gather', 'bloom', 'pairs', 'bloom'] },
  { at: 78.187, bpm: 110, title: 'UhUh', mood: 'honey', figures: ['zigzag', 'swing', 'pairs', 'zigzag'] },
  { at: 95.642, bpm: 112, title: 'LOVE ATTACK', mood: 'blush', figures: ['gather', 'drop', 'ripple', 'bloom'] },
  { at: 112.785, bpm: 118, title: 'Glow Up', mood: 'amber', figures: ['swing', 'ripple', 'bloom', 'pairs'] },
  { at: 129.056, bpm: 125, title: 'Deja Vu', mood: 'sage', figures: ['pairs', 'zigzag', 'pairs', 'swing'] },
  { at: 144.416, bpm: 135, title: 'Heart Drop', mood: 'blush', figures: ['drop', 'gather', 'drop', 'zigzag'] },
  { at: 158.638, bpm: 85, title: 'Runaway', mood: 'sage', figures: ['run', 'ripple', 'run', 'wings'] },
  { at: 181.226, bpm: 82, title: 'With', mood: 'honey', figures: ['wings', 'pairs', 'gather', 'bloom'] },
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
