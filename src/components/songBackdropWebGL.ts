import type { BackdropScene, RhythmFrame, Song, SongEra } from './stageDance';

export type BackdropEngineKind = 'wasm-webgl2' | 'canvas2d';

export interface BackdropEngine {
  readonly kind: BackdropEngineKind;
  resize(w: number, h: number, dpr: number): void;
  draw(song: Song, time: number, rhythm: RhythmFrame, dt: number): void;
  clear(): void;
  dispose(): void;
}

const ERA_INDEX: Record<SongEra, number> = {
  'floral-amber': 0,
  'ambergris-sea': 1,
  'soap-bubble': 2,
  'grass-dew': 3,
  'berry-pop': 4,
  'musk-pulse': 5,
  'neon-rush': 6,
  'starlight-ost': 7,
};

const SCENE_INDEX: Record<BackdropScene, number> = {
  'pinball-bumpers': 0,
  'ocean-hearts': 1,
  'sky-trails': 2,
  'seafoam-sparkles': 3,
  'velvet-pendulum': 4,
  'burning-petals': 5,
  'soap-bubbles': 6,
  'prism-burst': 7,
  'cotton-clouds': 8,
  'mint-ribbons': 9,
  'dew-ripples': 10,
  'sunbeam-motes': 11,
  'bloom-petals': 12,
  'heart-drop': 13,
  'sound-echo': 14,
  'xo-confetti': 15,
  'stage-beams': 16,
  'mirror-glint': 17,
  'pulse-bokeh': 18,
  'gold-shimmer': 19,
  'blossom-spiral': 20,
  'dot-matrix': 21,
  'dragon-ribbons': 22,
  'speed-streaks': 23,
  'night-highway': 24,
  'constellations': 25,
  'lantern-fireflies': 26,
  'radio-waves': 27,
  'aurora-lift': 28,
  'magic-stardust': 29,
};

const ERA_RGB_FLOAT: ReadonlyArray<readonly [number, number, number, number, number, number, number, number, number]> = [
  [0.635, 0.259, 0.298, 0.918, 0.612, 0.478, 0.973, 0.831, 0.722], // floral-amber
  [0.165, 0.478, 0.573, 0.494, 0.776, 0.855, 0.737, 0.910, 0.957], // ambergris-sea
  [0.235, 0.518, 0.463, 0.682, 0.871, 0.824, 0.808, 0.722, 0.925], // soap-bubble
  [0.220, 0.447, 0.282, 0.612, 0.792, 0.565, 0.894, 0.808, 0.541], // grass-dew
  [0.722, 0.220, 0.400, 0.957, 0.588, 0.682, 0.980, 0.776, 0.557], // berry-pop
  [0.604, 0.376, 0.165, 0.957, 0.784, 0.486, 0.847, 0.573, 0.384], // musk-pulse
  [0.267, 0.345, 0.659, 0.557, 0.651, 0.933, 0.949, 0.612, 0.714], // neon-rush
  [0.439, 0.306, 0.612, 0.776, 0.690, 0.933, 0.973, 0.855, 0.580], // starlight-ost
];

interface WasmSimExports {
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
}

const FLOATS_PER_INSTANCE = 12;

// Pass 1: Full-screen atmospheric field (1 triangle, zero vertex buffers)
const FIELD_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID & 1) << 2, (gl_VertexID & 2) << 1) - 1.0;
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

const FIELD_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec2 uRes;
uniform float uTime;
uniform float uPulse;
uniform float uBreath;
uniform float uSway;
uniform float uFade;
uniform float uScene;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uHighlight;
out vec4 fragColor;

void main() {
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

  // Subtle volumetric corner aura lobes
  vec2 c1 = vec2(0.42 * aspect + uSway * 0.08, 0.36 - uBreath * 0.06);
  vec2 c2 = vec2(-0.40 * aspect - uSway * 0.07, -0.34 + uBreath * 0.05);
  float lobe1 = exp(-dot(p - c1, p - c1) * 2.4);
  float lobe2 = exp(-dot(p - c2, p - c2) * 2.6);

  // Delicate per-scene optical wave/aurora/caustic ribbon
  float waveFreq = 3.2 + mod(uScene, 5.0) * 0.65;
  float waveA = sin(uv.x * waveFreq * 3.14159 + uTime * 0.75 + sin(uv.y * 4.0 + uTime * 0.4));
  float waveB = cos(uv.y * 5.0 - uTime * 0.55 + uv.x * 3.5);
  float ribbon = smoothstep(0.15, 0.95, 0.5 + 0.5 * waveA * waveB);

  // Slight edge-weighting so cards in center stay ultra-legible while margins glow softly
  float edge = smoothstep(0.18, 0.88, length((uv - 0.5) * vec2(1.15, 1.0)));

  vec3 col = mix(uSecondary, uPrimary, clamp(lobe1 * 0.7 + edge * 0.35, 0.0, 1.0));
  col = mix(col, uHighlight, ribbon * (0.28 + uPulse * 0.22));

  float alpha = (lobe1 * (0.065 + uPulse * 0.035) + lobe2 * (0.055 + uBreath * 0.03) + ribbon * edge * (0.04 + uPulse * 0.025)) * uFade;
  alpha = clamp(alpha, 0.0, 0.16);
  fragColor = vec4(col * alpha, alpha);
}
`;

// Pass 2: Single instanced draw call for 8 analytical SDF primitives (fwidth anti-aliased)
const PARTICLE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 aPose;  // x, y (px), size (px), rot (rad)
layout(location = 1) in vec4 aColor; // r, g, b, alpha
layout(location = 2) in vec4 aStyle; // shapeId, param1, param2, glow

uniform vec2 uRes;

out vec2 vLocal;
out vec4 vColor;
out vec4 vStyle;

void main() {
  // Quad corners via TRIANGLE_STRIP (0..3)
  vec2 corner = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID >> 1) * 2 - 1);
  float shape = aStyle.x;
  float pad = shape > 5.5 && shape < 6.5 ? 2.4 : 1.35;
  vec2 extent = shape > 5.5 && shape < 6.5
    ? vec2(aPose.z * 1.45, aPose.z * max(0.18, aStyle.y) * 1.8)
    : vec2(aPose.z * pad);

  float c = cos(aPose.w);
  float s = sin(aPose.w);
  vec2 offset = vec2(corner.x * extent.x, corner.y * extent.y);
  vec2 rotated = vec2(offset.x * c - offset.y * s, offset.x * s + offset.y * c);
  vec2 px = aPose.xy + rotated;

  vec2 ndc = (px / max(uRes, vec2(1.0))) * 2.0 - 1.0;
  ndc.y = -ndc.y;

  vLocal = corner * (shape > 5.5 && shape < 6.5 ? vec2(1.0, 1.0) : vec2(pad));
  vColor = aColor;
  vStyle = aStyle;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;

in vec2 vLocal;
in vec4 vColor;
in vec4 vStyle;
out vec4 fragColor;

// Analytical Heart SDF (Inigo Quilez)
float sdHeart(vec2 p) {
  p.x = abs(p.x);
  p.y = -p.y + 0.52;
  if (p.y + p.x > 1.0) {
    return sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - 0.35355;
  }
  vec2 a = p - vec2(0.0, 1.0);
  vec2 b = p - 0.5 * max(p.x + p.y, 0.0);
  return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y);
}

void main() {
  vec2 p = vLocal;
  float shape = floor(vStyle.x + 0.5);
  float param1 = vStyle.y;
  float glowAmt = vStyle.w;
  vec3 col = vColor.rgb;
  float outA = 0.0;

  if (shape < 0.5) {
    // 0: Soft Volumetric Bokeh / Glow Orb
    float r = length(p);
    float core = exp(-r * r * 3.8);
    float soft = exp(-r * r * 1.45);
    col = mix(col, vec3(1.0), core * 0.35);
    outA = (soft * 0.75 + core * 0.35) * vColor.a;
  } else if (shape < 1.5) {
    // 1: Thin-film Iridescent Soap Bubble
    float r = length(p);
    float aa = max(fwidth(r), 0.015);
    float inside = 1.0 - smoothstep(0.95 - aa, 0.95 + aa, r);
    float rim = smoothstep(0.68, 0.94, r) * inside;
    float thinRim = (1.0 - smoothstep(0.0, 0.075, abs(r - 0.92)));
    // Thin-film rainbow iridescence along rim angle
    float ang = atan(p.y, p.x);
    vec3 irid = 0.55 + 0.45 * cos(6.28318 * (param1 + ang * 0.16 + vec3(0.0, 0.33, 0.67)));
    // Upper-left specular crescent
    vec2 sp = p - vec2(-0.34, -0.34);
    float spec = exp(-dot(sp, sp) * 26.0) * inside;
    vec2 sp2 = p - vec2(0.40, 0.42);
    float spec2 = exp(-dot(sp2, sp2) * 38.0) * inside * 0.45;
    col = mix(col, irid, rim * 0.62);
    col = mix(col, vec3(1.0), clamp(spec * 0.95 + spec2 + thinRim * 0.35, 0.0, 1.0));
    outA = (inside * 0.16 + rim * 0.45 + thinRim * 0.55 + spec * 0.85 + spec2) * vColor.a;
  } else if (shape < 2.5) {
    // 2: Anti-Aliased Ring / Shockwave / Bumper
    float r = length(p);
    float thick = max(0.045, param1 * 0.55);
    float d = abs(r - 0.86) - thick;
    float aa = max(fwidth(d), 0.018);
    float ring = 1.0 - smoothstep(-aa, aa, d);
    float halo = exp(-abs(r - 0.86) * 7.5) * 0.45 * glowAmt;
    col = mix(col, vec3(1.0), ring * 0.25);
    outA = (ring * 0.88 + halo) * vColor.a;
  } else if (shape < 3.5) {
    // 3: 4-Point Diamond Star Sparkle
    vec2 ap = abs(p);
    float crossD = min(ap.x * 4.5 + ap.y * 0.75, ap.y * 4.5 + ap.x * 0.75);
    float star = 1.0 - smoothstep(0.55, 0.92, crossD);
    float core = exp(-dot(p, p) * 9.0);
    float rays = exp(-ap.x * 14.0) * exp(-ap.y * 2.2) + exp(-ap.y * 14.0) * exp(-ap.x * 2.2);
    col = mix(col, vec3(1.0), clamp(core * 0.75 + rays * 0.35, 0.0, 1.0));
    outA = clamp(star * 0.55 + rays * 0.55 + core * 0.6, 0.0, 1.15) * vColor.a;
  } else if (shape < 4.5) {
    // 4: Organic Blossom Petal SDF
    vec2 q = p * vec2(1.45, 1.05);
    float d = length(vec2(abs(q.x) + 0.45, q.y)) - 1.05;
    float aa = max(fwidth(d), 0.02);
    float fill = 1.0 - smoothstep(-aa, aa, d);
    float vein = exp(-abs(p.x) * 14.0) * fill * 0.35;
    col = mix(col, vec3(1.0), vein + smoothstep(-0.6, 0.7, -p.y) * 0.22);
    outA = fill * (0.78 + vein) * vColor.a;
  } else if (shape < 5.5) {
    // 5: Exact Analytical Heart SDF
    float d = sdHeart(p * 0.92);
    float aa = max(fwidth(d), 0.02);
    float fill = 1.0 - smoothstep(-aa, aa, d);
    float sheen = exp(-dot(p - vec2(-0.22, -0.18), p - vec2(-0.22, -0.18)) * 9.0) * fill;
    col = mix(col, vec3(1.0), sheen * 0.45);
    outA = fill * (0.85 + sheen * 0.2) * vColor.a;
  } else if (shape < 6.5) {
    // 6: Oriented Light Streak / Ribbon / Beam / Shooting Star
    float along = p.x * 0.5 + 0.5; // 0 = tail, 1 = head
    float lateral = exp(-p.y * p.y * 7.5);
    float taper = smoothstep(0.0, 0.82, along) * (1.0 - smoothstep(0.88, 1.0, along));
    float head = exp(-dot(vec2((p.x - 0.82) * 3.5, p.y * 2.2), vec2((p.x - 0.82) * 3.5, p.y * 2.2)));
    col = mix(col, vec3(1.0), head * 0.55);
    outA = (lateral * taper * 0.85 + head * 0.5 * glowAmt) * vColor.a;
  } else {
    // 7: Faceted Prism / Mirror Shard / Confetti Tile
    vec2 ap = abs(p);
    float d = (ap.x * 1.25 + ap.y * 0.85) - 0.88;
    float aa = max(fwidth(d), 0.02);
    float fill = 1.0 - smoothstep(-aa, aa, d);
    float facet = smoothstep(-0.15, 0.35, p.x * 0.7 - p.y * 0.5);
    col = mix(col, vec3(1.0), facet * 0.48);
    outA = fill * (0.72 + facet * 0.35) * vColor.a;
  }

  if (outA < 0.003) discard;
  outA = clamp(outA, 0.0, 0.85);
  fragColor = vec4(col * outA, outA);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

let cachedWasmModule: Promise<WebAssembly.Module> | null = null;

function loadWasmModule(url: string): Promise<WebAssembly.Module> {
  if (!cachedWasmModule) {
    cachedWasmModule = (async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Failed to fetch Wasm (${response.status})`);
      if (typeof WebAssembly.compileStreaming === 'function') {
        try {
          return await WebAssembly.compileStreaming(response.clone());
        } catch {
          // Fallback if server serves generic octet-stream MIME type
        }
      }
      const bytes = await response.arrayBuffer();
      return WebAssembly.compile(bytes);
    })();
  }
  return cachedWasmModule;
}

async function createCanvas2DFallback(canvas: HTMLCanvasElement): Promise<BackdropEngine> {
  const { drawSongBackdrop } = await import('./songBackdrop');
  const ctx = canvas.getContext('2d');
  let logicalW = 0;
  let logicalH = 0;
  const clear = () => {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  return {
    kind: 'canvas2d',
    resize(w, h, dpr) {
      logicalW = w;
      logicalH = h;
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    draw(song, time, rhythm) {
      if (!ctx || logicalW <= 0 || logicalH <= 0) return;
      drawSongBackdrop(ctx, logicalW, logicalH, song, time, rhythm);
    },
    clear,
    dispose: clear,
  };
}

/**
 * Creates the hybrid WebAssembly (physics/particle simulation) + WebGL2 (instanced SDF + ambient field)
 * backdrop engine on the given canvas. Automatically falls back to Canvas 2D if WebGL2 or Wasm is unavailable.
 */
export async function createBackdropEngine(
  canvas: HTMLCanvasElement,
  wasmUrl: string,
): Promise<BackdropEngine> {
  try {
    if (typeof WebAssembly === 'undefined') {
      return createCanvas2DFallback(canvas);
    }

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'low-power',
    });
    if (!gl) {
      return createCanvas2DFallback(canvas);
    }

    const fieldProg = linkProgram(gl, FIELD_VS, FIELD_FS);
    const particleProg = linkProgram(gl, PARTICLE_VS, PARTICLE_FS);
    if (!fieldProg || !particleProg) {
      if (fieldProg) gl.deleteProgram(fieldProg);
      if (particleProg) gl.deleteProgram(particleProg);
      return createCanvas2DFallback(canvas);
    }

    const module = await loadWasmModule(wasmUrl);
    const instance = await WebAssembly.instantiate(module);
    const wasm = instance.exports as unknown as WasmSimExports;

    const maxInstances = wasm.get_max_instances();
    const bufPtr = wasm.get_buffer_ptr();
    const strideBytes = FLOATS_PER_INSTANCE * 4;
    let wasmView = new Float32Array(wasm.memory.buffer, bufPtr, maxInstances * FLOATS_PER_INSTANCE);

    const fieldVao = gl.createVertexArray();
    const particleVao = gl.createVertexArray();
    const instanceBuf = gl.createBuffer();
    if (!fieldVao || !particleVao || !instanceBuf) {
      return createCanvas2DFallback(canvas);
    }

    gl.bindVertexArray(particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, maxInstances * strideBytes, gl.DYNAMIC_DRAW);

    // aPose (loc 0), aColor (loc 1), aStyle (loc 2) — all instanced per particle
    for (let loc = 0; loc < 3; loc++) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, strideBytes, loc * 16);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);

    const uField = {
      res: gl.getUniformLocation(fieldProg, 'uRes'),
      time: gl.getUniformLocation(fieldProg, 'uTime'),
      pulse: gl.getUniformLocation(fieldProg, 'uPulse'),
      breath: gl.getUniformLocation(fieldProg, 'uBreath'),
      sway: gl.getUniformLocation(fieldProg, 'uSway'),
      fade: gl.getUniformLocation(fieldProg, 'uFade'),
      scene: gl.getUniformLocation(fieldProg, 'uScene'),
      primary: gl.getUniformLocation(fieldProg, 'uPrimary'),
      secondary: gl.getUniformLocation(fieldProg, 'uSecondary'),
      highlight: gl.getUniformLocation(fieldProg, 'uHighlight'),
    };
    const uParticleRes = gl.getUniformLocation(particleProg, 'uRes');

    let logicalW = 0;
    let logicalH = 0;
    let contextLost = false;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
      wasm.reset();
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    return {
      kind: 'wasm-webgl2',
      resize(w, h, dpr) {
        logicalW = w;
        logicalH = h;
        const pw = Math.max(1, Math.round(w * dpr));
        const ph = Math.max(1, Math.round(h * dpr));
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
        if (!contextLost) {
          gl.viewport(0, 0, canvas.width, canvas.height);
        }
      },
      draw(song, time, rhythm, dt) {
        if (contextLost || logicalW <= 0 || logicalH <= 0) return;

        const beat = Math.min(32, Math.max(0, ((time - song.at) * song.bpm) / 60));
        const fade = Math.min(1, beat / 1.4, Math.max(0, 32 - beat) / 1.4);

        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (fade <= 0.005) return;

        const eraId = ERA_INDEX[song.era];
        const sceneId = SCENE_INDEX[song.scene];
        const compact = logicalW < 640 ? 1 : 0;

        // 1. Run Wasm physics simulation (zero-copy output into linear memory)
        const count = wasm.step(
          dt,
          logicalW,
          logicalH,
          sceneId,
          eraId,
          beat,
          rhythm.pulse,
          rhythm.breath,
          rhythm.sway,
          fade,
          compact,
        );

        // Refresh TypedArray view if Wasm memory ever grew
        if (wasmView.buffer !== wasm.memory.buffer) {
          wasmView = new Float32Array(wasm.memory.buffer, bufPtr, maxInstances * FLOATS_PER_INSTANCE);
        }

        // 2. Pass 1: Atmospheric shader field (1 triangle)
        const rgb = ERA_RGB_FLOAT[eraId];
        gl.useProgram(fieldProg);
        gl.bindVertexArray(fieldVao);
        gl.uniform2f(uField.res, logicalW, logicalH);
        gl.uniform1f(uField.time, time);
        gl.uniform1f(uField.pulse, rhythm.pulse);
        gl.uniform1f(uField.breath, rhythm.breath);
        gl.uniform1f(uField.sway, rhythm.sway);
        gl.uniform1f(uField.fade, fade);
        gl.uniform1f(uField.scene, sceneId);
        gl.uniform3f(uField.primary, rgb[0], rgb[1], rgb[2]);
        gl.uniform3f(uField.secondary, rgb[3], rgb[4], rgb[5]);
        gl.uniform3f(uField.highlight, rgb[6], rgb[7], rgb[8]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        // 3. Pass 2: Upload Wasm instance buffer & render all SDF particles in 1 instanced draw call
        if (count > 0) {
          gl.useProgram(particleProg);
          gl.bindVertexArray(particleVao);
          gl.uniform2f(uParticleRes, logicalW, logicalH);
          gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, wasmView.subarray(0, count * FLOATS_PER_INSTANCE));
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        }
      },
      clear() {
        if (contextLost) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      },
      dispose() {
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        wasm.reset();
        if (!contextLost) {
          gl.deleteBuffer(instanceBuf);
          gl.deleteVertexArray(fieldVao);
          gl.deleteVertexArray(particleVao);
          gl.deleteProgram(fieldProg);
          gl.deleteProgram(particleProg);
        }
      },
    };
  } catch {
    return createCanvas2DFallback(canvas);
  }
}
