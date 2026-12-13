import { describe, expect, it } from 'vitest';
import { charWaveAt, currentSong, danceAt, MEDLEY_DURATION, rhythmAt, songs } from './stageDance';

describe('RESCENE mini stage', () => {
  it('matches the 32-beat edits and switches on the exact cue, including the loop', () => {
    expect(songs).toHaveLength(31);
    for (const [index, song] of songs.entries()) {
      const end = songs[index + 1]?.at ?? MEDLEY_DURATION;
      expect(Math.abs(end - song.at - 32 * 60 / song.bpm)).toBeLessThan(.002);
      expect(currentSong(song.at)).toBe(song);
      expect(currentSong(end - .001)).toBe(song);
    }
    expect(currentSong(0).title).toBe('Pinball');
    expect(currentSong(MEDLEY_DURATION - .001).title).toBe('With');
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

  it('produces bounded, loop-continuous ambient rhythm envelopes across every song', () => {
    for (const song of songs) {
      const start = rhythmAt(song, song.at);
      const end = rhythmAt(song, song.at + (32 * 60) / song.bpm);
      expect(start.pulse).toBeCloseTo(0);
      expect(end.pulse).toBeCloseTo(0);
      expect(start.breath).toBeCloseTo(0);
      expect(end.breath).toBeCloseTo(0);
      expect(start.sway).toBeCloseTo(0);
      expect(end.sway).toBeCloseTo(0);
      expect(start.phrase).toBeCloseTo(0);
      expect(end.phrase).toBeCloseTo(1);

      let maxPulse = 0;
      for (let beat = 0; beat <= 32; beat += 0.07) {
        const frame = rhythmAt(song, song.at + (beat * 60) / song.bpm);
        expect(frame.pulse).toBeGreaterThanOrEqual(0);
        expect(frame.pulse).toBeLessThanOrEqual(1);
        expect(frame.breath).toBeGreaterThanOrEqual(0);
        expect(frame.breath).toBeLessThanOrEqual(1);
        expect(frame.sway).toBeGreaterThanOrEqual(-1);
        expect(frame.sway).toBeLessThanOrEqual(1);
        expect(frame.phrase).toBeGreaterThanOrEqual(0);
        expect(frame.phrase).toBeLessThanOrEqual(1);
        if (frame.pulse > maxPulse) maxPulse = frame.pulse;
      }
      expect(maxPulse).toBeGreaterThan(0.9);
    }
  });

  it('produces subtle, phrase-continuous traveling wave motion for individual title characters', () => {
    for (const song of songs) {
      const start = charWaveAt(song, song.at, 3);
      const midBoundary = charWaveAt(song, song.at + (8 * 60) / song.bpm, 3);
      const end = charWaveAt(song, song.at + (32 * 60) / song.bpm, 3);
      expect(start).toEqual({ y: 0, angle: 0, scale: 1 });
      expect(midBoundary).toEqual({ y: 0, angle: 0, scale: 1 });
      expect(end).toEqual({ y: 0, angle: 0, scale: 1 });

      const sampleTime = song.at + (2.25 * 60) / song.bpm;
      const c0 = charWaveAt(song, sampleTime, 0);
      const c2 = charWaveAt(song, sampleTime, 2);
      expect(c0.y).not.toBeCloseTo(c2.y, 2);
      for (let i = 0; i < 16; i++) {
        const frame = charWaveAt(song, sampleTime, i);
        expect(frame.y).toBeLessThanOrEqual(0);
        expect(frame.y).toBeGreaterThanOrEqual(-2.7);
        expect(Math.abs(frame.angle)).toBeLessThanOrEqual(2.05);
        expect(frame.scale).toBeGreaterThanOrEqual(1);
        expect(frame.scale).toBeLessThanOrEqual(1.033);
      }
    }
  });
});
