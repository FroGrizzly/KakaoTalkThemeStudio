import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { drawSongBackdrop } from './songBackdrop';
import { charWaveAt, currentSong, danceAt, MEDLEY_DURATION, rhythmAt, songs } from './stageDance';

function createMockCanvasContext() {
  let saveDepth = 0;
  let clearCount = 0;
  let drawOps = 0;
  const assertFinite = (...nums: number[]) => {
    for (const n of nums) {
      if (!Number.isFinite(n)) throw new Error(`Non-finite canvas coordinate: ${n}`);
    }
  };
  const grad = {
    addColorStop(offset: number, color: string) {
      assertFinite(offset);
      if (offset < 0 || offset > 1) throw new Error(`Color stop out of range: ${offset}`);
      if (!color) throw new Error('Empty color stop');
    },
  };
  const ctx = {
    fillStyle: '' as string | typeof grad,
    strokeStyle: '' as string | typeof grad,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    clearRect(x: number, y: number, w: number, h: number) {
      assertFinite(x, y, w, h);
      clearCount += 1;
    },
    save() {
      saveDepth += 1;
    },
    restore() {
      saveDepth -= 1;
      if (saveDepth < 0) throw new Error('Unbalanced restore()');
    },
    translate(x: number, y: number) {
      assertFinite(x, y);
    },
    rotate(angle: number) {
      assertFinite(angle);
    },
    beginPath() {},
    closePath() {},
    moveTo(x: number, y: number) {
      assertFinite(x, y);
    },
    lineTo(x: number, y: number) {
      assertFinite(x, y);
    },
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number) {
      assertFinite(cpx, cpy, x, y);
    },
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number) {
      assertFinite(cp1x, cp1y, cp2x, cp2y, x, y);
    },
    arc(x: number, y: number, r: number, s: number, e: number) {
      assertFinite(x, y, r, s, e);
      if (r < 0) throw new Error(`Negative arc radius: ${r}`);
    },
    fill() {
      drawOps += 1;
    },
    stroke() {
      drawOps += 1;
    },
    createLinearGradient(x0: number, y0: number, x1: number, y1: number) {
      assertFinite(x0, y0, x1, y1);
      return grad;
    },
    createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number) {
      assertFinite(x0, y0, r0, x1, y1, r1);
      if (r0 < 0 || r1 < 0) throw new Error(`Negative radial gradient radius: ${r0}, ${r1}`);
      return grad;
    },
  };
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    getState: () => ({ saveDepth, clearCount, drawOps }),
    resetOps: () => {
      clearCount = 0;
      drawOps = 0;
    },
  };
}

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
      expect(maxPulse).toBeGreaterThan(0.75);
    }
  });

  it('produces subtle, phrase-continuous traveling wave motion for individual title characters', () => {
    for (const song of songs) {
      const start = charWaveAt(song, song.at, 3);
      const midBoundary = charWaveAt(song, song.at + (8 * 60) / song.bpm, 3);
      const end = charWaveAt(song, song.at + (32 * 60) / song.bpm, 3);
      expect(start).toEqual({ x: 0, y: 0, angle: 0, scale: 1 });
      expect(midBoundary).toEqual({ x: 0, y: 0, angle: 0, scale: 1 });
      expect(end).toEqual({ x: 0, y: 0, angle: 0, scale: 1 });

      const sampleTime = song.at + (2.25 * 60) / song.bpm;
      const c0 = charWaveAt(song, sampleTime, 0);
      const c2 = charWaveAt(song, sampleTime, 2);
      expect(Math.hypot(c0.x - c2.x, c0.y - c2.y, c0.angle - c2.angle)).toBeGreaterThan(0.05);
      for (let i = 0; i < 16; i++) {
        const frame = charWaveAt(song, sampleTime, i);
        expect(Math.abs(frame.x)).toBeLessThanOrEqual(1.2);
        expect(frame.y).toBeLessThanOrEqual(0);
        expect(frame.y).toBeGreaterThanOrEqual(-2.7);
        expect(Math.abs(frame.angle)).toBeLessThanOrEqual(2.05);
        expect(frame.scale).toBeGreaterThanOrEqual(1);
        expect(frame.scale).toBeLessThanOrEqual(1.033);
      }
      const titleFrame = charWaveAt(song, sampleTime, 0, 'title');
      const bodyFrame = charWaveAt(song, sampleTime, 0, 'body');
      const blockFrame = charWaveAt(song, sampleTime, 0, 'block');
      expect(Math.abs(bodyFrame.y)).toBeLessThanOrEqual(Math.abs(titleFrame.y) + 1e-6);
      expect(Math.abs(blockFrame.y)).toBeLessThanOrEqual(Math.abs(bodyFrame.y) + 1e-6);
      expect(Math.abs(bodyFrame.angle)).toBeLessThanOrEqual(0.86);
      expect(Math.abs(blockFrame.angle)).toBeLessThanOrEqual(0.36);
    }
  });

  it('renders every song backdrop scene cleanly across desktop and mobile without NaN coordinates or leaked canvas state', () => {
    const distinctScenes = new Set(songs.map(song => song.scene));
    expect(distinctScenes.size).toBe(30);

    const mock = createMockCanvasContext();
    const viewports: ReadonlyArray<readonly [number, number]> = [
      [1440, 900],
      [390, 844],
    ];

    for (const song of songs) {
      for (const [w, h] of viewports) {
        // Song boundary: fade === 0, should only clearRect and emit zero draw ops
        mock.resetOps();
        drawSongBackdrop(mock.ctx, w, h, song, song.at, rhythmAt(song, song.at));
        expect(mock.getState()).toEqual({ saveDepth: 0, clearCount: 1, drawOps: 0 });

        // Active mid-song beats: must draw geometry cleanly with balanced save/restore
        for (const beat of [2.5, 11.25, 22.75, 30.2]) {
          const time = song.at + (beat * 60) / song.bpm;
          mock.resetOps();
          drawSongBackdrop(mock.ctx, w, h, song, time, rhythmAt(song, time));
          const state = mock.getState();
          expect(state.clearCount).toBe(1);
          expect(state.saveDepth).toBe(0);
          expect(state.drawOps, `${song.title} (${song.scene}) @ beat ${beat}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('simulates all 30 scenes cleanly in the compiled WebAssembly physics module', async () => {
    const wasmBytes = readFileSync(resolve(process.cwd(), 'public/wasm/backdrop-sim.wasm'));
    const { instance } = await WebAssembly.instantiate(wasmBytes);
    const exports = instance.exports as unknown as {
      memory: WebAssembly.Memory;
      get_buffer_ptr(): number;
      get_max_instances(): number;
      reset(): void;
      step(
        dt: number,
        w: number,
        h: number,
        sceneId: number,
        eraId: number,
        beat: number,
        pulse: number,
        breath: number,
        sway: number,
        fade: number,
        compact: number,
      ): number;
    };

    const ptr = exports.get_buffer_ptr();
    const max = exports.get_max_instances();
    expect(max).toBe(256);

    const view = new Float32Array(exports.memory.buffer, ptr, max * 12);

    // Zero fade produces 0 instances immediately
    expect(exports.step(0.016, 1440, 900, 0, 0, 0, 0, 0, 0, 0, 0)).toBe(0);

    for (let sceneId = 0; sceneId < 30; sceneId++) {
      for (const compact of [0, 1]) {
        exports.reset();
        const w = compact ? 390 : 1440;
        const h = compact ? 844 : 900;
        const count = exports.step(0.016, w, h, sceneId, sceneId % 8, 6.5, 0.72, 0.5, 0.25, 1.0, compact);
        expect(count, `scene ${sceneId} compact=${compact}`).toBeGreaterThan(30);
        expect(count).toBeLessThanOrEqual(max);
        for (let i = 0; i < count; i++) {
          const base = i * 12;
          for (let j = 0; j < 12; j++) {
            expect(Number.isFinite(view[base + j]), `scene ${sceneId} i=${i} j=${j}`).toBe(true);
          }
          expect(view[base + 2]).toBeGreaterThan(0); // size > 0
          expect(view[base + 7]).toBeGreaterThanOrEqual(0); // alpha >= 0
          expect(view[base + 7]).toBeLessThanOrEqual(0.56); // alpha capped subtly
          expect(view[base + 8]).toBeGreaterThanOrEqual(0); // shapeId 0..7
          expect(view[base + 8]).toBeLessThanOrEqual(7);
        }
      }
    }
  });
});
