import { describe, expect, it } from 'vitest';
import { currentSong, danceAt, songs } from './stageDance';

describe('RESCENE mini stage', () => {
  it('matches the 32-beat edits and switches on the exact cue, including the loop', () => {
    expect(songs).toHaveLength(11);
    for (const [index, song] of songs.entries()) {
      const end = songs[index + 1]?.at ?? 204.640794;
      expect(Math.abs(end - song.at - 32 * 60 / song.bpm)).toBeLessThan(.001);
      expect(currentSong(song.at)).toBe(song);
      expect(currentSong(end - .001)).toBe(song);
    }
    expect(currentSong(0).title).toBe('Pinball');
  });

  it('uses a different formation sequence for each track', () => {
    expect(new Set(songs.map(song => song.figures.join(','))).size).toBe(songs.length);
  });

  it('lines up on phrase boundaries and keeps the five dolls separated', () => {
    for (const song of songs) {
      for (let beat = 0; beat <= 32; beat += .125) {
        const time = song.at + beat * 60 / song.bpm;
        let previous = -Infinity;
        for (const lane of [-2, -1, 0, 1, 2]) {
          const { x, y, angle } = danceAt(song, time, lane);
          const center = lane * 72 + x;
          expect(center - previous).toBeGreaterThanOrEqual(60);
          expect(Math.abs(angle)).toBeLessThanOrEqual(21);
          if (beat % 8 === 0) expect(Math.hypot(x, y, angle)).toBeCloseTo(0);
          previous = center;
        }
      }
    }
  });
});
