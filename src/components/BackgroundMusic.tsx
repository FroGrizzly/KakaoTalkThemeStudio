import { Loader2, Music2, Pause } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MiniStage, type StageFrameListener } from './MiniStage';
import { charWaveAt, currentSong, rhythmAt, type RhythmTier, type Song } from './stageDance';
import { useStudioStore } from '../store/useStudioStore';

import type { BackdropEngine } from './songBackdropWebGL';

interface RhythmTarget {
  el: HTMLElement;
  phase: number;
  tier: RhythmTier;
}

interface ChromeNodes {
  ribbonFill: HTMLElement | null;
  ribbonSheen: HTMLElement | null;
  orbA: HTMLElement | null;
  orbB: HTMLElement | null;
  brandMark: HTMLElement | null;
  workshopMark: HTMLElement | null;
  backdropCanvas: HTMLCanvasElement | null;
  isStudio: boolean;
}

let cachedBackdropEngine: BackdropEngine | null = null;
let cachedBackdropCanvas: HTMLCanvasElement | null = null;
let backdropEngineLoader: Promise<BackdropEngine | null> | null = null;

function ensureBackdropEngine(canvas: HTMLCanvasElement | null): Promise<BackdropEngine | null> {
  if (!canvas) return Promise.resolve(null);
  if (cachedBackdropEngine && cachedBackdropCanvas === canvas) {
    return Promise.resolve(cachedBackdropEngine);
  }
  if (cachedBackdropEngine && cachedBackdropCanvas !== canvas) {
    cachedBackdropEngine.dispose();
    cachedBackdropEngine = null;
    cachedBackdropCanvas = null;
    backdropEngineLoader = null;
  }
  if (!backdropEngineLoader) {
    const wasmUrl = `${import.meta.env.BASE_URL}wasm/backdrop-sim.wasm`;
    backdropEngineLoader = import('./songBackdropWebGL')
      .then((m) => m.createBackdropEngine(canvas, wasmUrl))
      .then((engine) => {
        cachedBackdropEngine = engine;
        cachedBackdropCanvas = canvas;
        canvas.dataset.backdropEngine = engine.kind;
        const dpr = Math.min(window.devicePixelRatio || 1, engine.kind === 'wasm-webgl2' ? 1.5 : 1.25);
        engine.resize(window.innerWidth || 0, window.innerHeight || 0, dpr);
        return engine;
      })
      .catch(() => {
        backdropEngineLoader = null;
        return null;
      });
  }
  return backdropEngineLoader;
}

const SKIP_ANCESTOR_SELECTOR =
  '.phone-mockup-shell, .mini-stage, .sr-only, .rhythm-text, .rhythm-char, pre, code, input, textarea, select, option, [contenteditable="true"], [data-rhythm-skip]';

const AUTO_TEXT_SELECTOR =
  'h1, h2, h3, h4, p, li, dt, dd, summary, a, button, label, span, div';

function hasDirectVisibleText(el: HTMLElement): boolean {
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent && node.textContent.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function collectChromeNodes(): ChromeNodes {
  const backdropCanvas = document.querySelector<HTMLCanvasElement>('.rhythm-backdrop-canvas');
  const isStudio = document.querySelector<HTMLElement>('.app-shell')?.dataset.mode === 'studio';
  if (backdropCanvas && cachedBackdropEngine && cachedBackdropCanvas === backdropCanvas) {
    if (isStudio) {
      cachedBackdropEngine.clear();
    } else {
      const dpr = Math.min(window.devicePixelRatio || 1, cachedBackdropEngine.kind === 'wasm-webgl2' ? 1.5 : 1.25);
      cachedBackdropEngine.resize(window.innerWidth || 0, window.innerHeight || 0, dpr);
    }
  }
  return {
    ribbonFill: document.querySelector<HTMLElement>('.rhythm-ribbon-fill'),
    ribbonSheen: document.querySelector<HTMLElement>('.rhythm-ribbon-sheen'),
    orbA: document.querySelector<HTMLElement>('.rhythm-orb-a'),
    orbB: document.querySelector<HTMLElement>('.rhythm-orb-b'),
    brandMark: document.querySelector<HTMLElement>('.brand img'),
    workshopMark: document.querySelector<HTMLElement>('.gallery-toolbar h1 img'),
    backdropCanvas,
    isStudio,
  };
}

const MAX_CHAR_TARGETS = 480;
const MAX_BLOCK_TARGETS = 140;

function collectRhythmTargets(touched: Set<HTMLElement>): RhythmTarget[] {
  const root = document.getElementById('root');
  if (!root) return [];

  const vh = window.innerHeight || 900;
  const targets: RhythmTarget[] = [];
  const nextSet = new Set<HTMLElement>();

  // 1. Explicit per-character <RhythmText> wrappers (check bounding rect once per wrapper, not per char)
  let charCount = 0;
  for (const wrapper of root.querySelectorAll<HTMLElement>('.rhythm-text')) {
    if (charCount >= MAX_CHAR_TARGETS) break;
    if (wrapper.closest('.phone-mockup-shell, .mini-stage, [data-rhythm-skip]')) continue;
    const wr = wrapper.getBoundingClientRect();
    if (wr.width <= 0 || wr.height <= 0 || wr.bottom < -48 || wr.top > vh + 48) continue;
    const basePhase = wr.left * 0.032 + wr.top * 0.014;
    const chars = wrapper.querySelectorAll<HTMLElement>('.rhythm-char');
    for (let i = 0; i < chars.length && charCount < MAX_CHAR_TARGETS; i++) {
      const el = chars[i];
      const tier: RhythmTier = el.dataset.rhythmTier === 'title' ? 'title' : 'body';
      targets.push({ el, phase: basePhase + i * 0.42, tier });
      nextSet.add(el);
      touched.add(el);
      charCount += 1;
    }
  }

  // 2. Automatic whole-web leaf text elements (outside simulated KakaoTalk preview & form controls)
  let blockCount = 0;
  for (const el of root.querySelectorAll<HTMLElement>(AUTO_TEXT_SELECTOR)) {
    if (blockCount >= MAX_BLOCK_TARGETS) break;
    if (nextSet.has(el)) continue;
    const cl = el.classList;
    if (
      cl.contains('rhythm-char') ||
      cl.contains('rhythm-word') ||
      cl.contains('rhythm-space') ||
      cl.contains('rhythm-text')
    ) {
      continue;
    }
    if (el.tagName === 'DIV' && el.childElementCount > 0) continue;
    if (el.getAttribute('aria-hidden') === 'true') continue;
    if (!hasDirectVisibleText(el)) continue;
    if (el.tagName === 'LABEL' && el.querySelector('input, select, textarea')) continue;
    if (el.childElementCount > 0 && el.querySelector('.rhythm-char, input, textarea, select')) continue;
    if (el.closest(SKIP_ANCESTOR_SELECTOR)) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0 || r.bottom < -48 || r.top > vh + 48) continue;
    const phase = r.left * 0.032 + r.top * 0.014;
    targets.push({ el, phase, tier: 'block' });
    nextSet.add(el);
    touched.add(el);
    blockCount += 1;
  }

  // Clear elements that scrolled out of view or were replaced
  for (const prev of touched) {
    if (!nextSet.has(prev)) {
      prev.style.transform = '';
      if (!prev.isConnected) touched.delete(prev);
    }
  }

  return targets;
}

function applyRhythmFrame(
  chrome: ChromeNodes,
  halo: HTMLElement | null,
  targets: RhythmTarget[],
  song: Song,
  time: number,
  rhythm: ReturnType<typeof rhythmAt>,
  dt: number,
) {
  const { pulse, breath, sway, phrase } = rhythm;
  if (chrome.ribbonFill) chrome.ribbonFill.style.opacity = (0.28 + pulse * 0.56).toFixed(3);
  if (chrome.ribbonSheen) {
    chrome.ribbonSheen.style.transform = `translate3d(${(phrase * 120 - 20).toFixed(2)}%, 0, 0)`;
    chrome.ribbonSheen.style.opacity = (0.3 + pulse * 0.6).toFixed(3);
  }
  // Motion-matched ambient orb drift & mascot nod per song genre/MV style
  const orbX = song.motion === 'rush' ? 24 : song.motion === 'float' ? 22 : song.motion === 'nostalgia' ? 10 : 16;
  const orbY = song.motion === 'float' ? -18 : song.motion === 'heartbeat' ? -6 : -10;
  const orbScale = song.motion === 'heartbeat' ? 0.11 * pulse : 0.07 * breath;
  if (chrome.orbA) {
    chrome.orbA.style.transform = `translate3d(${(sway * orbX).toFixed(1)}px, ${(breath * orbY).toFixed(1)}px, 0) scale(${(1 + orbScale).toFixed(3)})`;
    chrome.orbA.style.opacity = (0.075 + breath * 0.065 + pulse * 0.045).toFixed(3);
  }
  if (chrome.orbB) {
    chrome.orbB.style.transform = `translate3d(${(-sway * orbX * 0.85).toFixed(1)}px, ${(breath * -orbY * 0.8).toFixed(1)}px, 0) scale(${(1 + pulse * 0.07).toFixed(3)})`;
    chrome.orbB.style.opacity = (0.06 + pulse * 0.065).toFixed(3);
  }
  if (halo) {
    const haloScale = song.motion === 'spark' || song.motion === 'heartbeat' ? 0.28 : 0.2;
    halo.style.transform = `scale(${(1 + pulse * haloScale).toFixed(3)})`;
    halo.style.opacity = (0.14 + pulse * 0.48).toFixed(3);
  }
  const nodX = song.motion === 'rush' ? sway * 1.4 : song.motion === 'float' ? sway * 1.1 : 0;
  const nodY = song.motion === 'nostalgia' ? -pulse * 1.1 : -pulse * 2.0;
  const nodDeg = song.motion === 'nostalgia' ? sway * 0.9 : sway * 1.7;
  const nod = `translate3d(${nodX.toFixed(2)}px, ${nodY.toFixed(2)}px, 0) rotate(${nodDeg.toFixed(2)}deg)`;
  if (chrome.brandMark) chrome.brandMark.style.transform = nod;
  if (chrome.workshopMark) chrome.workshopMark.style.transform = nod;

  for (let i = 0; i < targets.length; i++) {
    const { el, phase, tier } = targets[i];
    const { x, y, angle, scale } = charWaveAt(song, time, phase, tier);
    el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${angle.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
  }

  if (cachedBackdropEngine && cachedBackdropCanvas === chrome.backdropCanvas && !chrome.isStudio) {
    cachedBackdropEngine.draw(song, time, rhythm, dt);
  }
}

function clearAllRhythm(chrome: ChromeNodes, halo: HTMLElement | null, touched: Set<HTMLElement>) {
  for (const el of [
    chrome.ribbonFill,
    chrome.ribbonSheen,
    chrome.orbA,
    chrome.orbB,
    chrome.brandMark,
    chrome.workshopMark,
  ]) {
    if (!el) continue;
    el.style.transform = '';
    el.style.opacity = '';
  }
  if (cachedBackdropEngine && cachedBackdropCanvas === chrome.backdropCanvas) {
    cachedBackdropEngine.clear();
  }
  for (const el of touched) {
    el.style.transform = '';
  }
  touched.clear();
  if (halo) {
    halo.style.transform = '';
    halo.style.opacity = '';
  }
}

export function BackgroundMusic() {
  const [hidden, setHidden] = useState(false);
  const hiddenRef = useRef(false);
  const [stageAudio, setStageAudio] = useState<HTMLAudioElement | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const haloRef = useRef<HTMLSpanElement>(null);
  const stageListenerRef = useRef<StageFrameListener | null>(null);
  const [state, setState] = useState<'paused' | 'loading' | 'playing'>('paused');
  const setStatusMessage = useStudioStore((store) => store.setStatusMessage);
  const active = state !== 'paused';

  const removeStage = useCallback(() => setStageAudio(null), []);
  const hideStage = useCallback(() => {
    hiddenRef.current = true;
    setHidden(true);
  }, []);
  const registerStageListener = useCallback((listener: StageFrameListener | null) => {
    stageListenerRef.current = listener;
  }, []);

  // Single shared rAF loop for subtle whole-web beat rhythm + MiniStage dolls (phase-locked).
  useEffect(() => {
    const root = document.documentElement;
    const player = audio.current;
    const touched = new Set<HTMLElement>();
    let chrome = collectChromeNodes();

    if (state !== 'playing' || !player) {
      delete root.dataset.music;
      delete root.dataset.musicEra;
      delete root.dataset.musicMotion;
      clearAllRhythm(chrome, haloRef.current, touched);
      return;
    }

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let refreshFrame = 0;
    let scrollTimer = 0;
    let lastScrollRebuild = 0;
    let lastTime = -1;
    let lastPerfNow = performance.now();
    let lastEra: Song['era'] | null = null;
    let lastMotion: Song['motion'] | null = null;
    let targets: RhythmTarget[] = [];

    const syncEra = (song: Song) => {
      if (song.era !== lastEra) {
        lastEra = song.era;
        root.dataset.musicEra = song.era;
      }
      if (song.motion !== lastMotion) {
        lastMotion = song.motion;
        root.dataset.musicMotion = song.motion;
      }
    };

    const rebuildTargetsOnly = () => {
      refreshFrame = 0;
      targets = motion.matches || document.hidden ? [] : collectRhythmTargets(touched);
    };

    const rebuildTargets = () => {
      refreshFrame = 0;
      chrome = collectChromeNodes();
      targets = motion.matches || document.hidden ? [] : collectRhythmTargets(touched);
    };

    const scheduleRebuild = () => {
      if (refreshFrame) return;
      refreshFrame = requestAnimationFrame(rebuildTargets);
    };

    // Throttle scroll-driven target scans to avoid 60Hz DOM geometry walks while scrolling long lists
    const scheduleScrollRebuild = () => {
      const now = performance.now();
      const elapsed = now - lastScrollRebuild;
      if (elapsed >= 120) {
        lastScrollRebuild = now;
        if (!refreshFrame) refreshFrame = requestAnimationFrame(rebuildTargetsOnly);
      } else if (!scrollTimer) {
        scrollTimer = window.setTimeout(() => {
          scrollTimer = 0;
          lastScrollRebuild = performance.now();
          if (!refreshFrame) refreshFrame = requestAnimationFrame(rebuildTargetsOnly);
        }, 120 - elapsed);
      }
    };

    root.dataset.music = 'playing';
    syncEra(currentSong(player.currentTime));
    if (!motion.matches && chrome.backdropCanvas) {
      void ensureBackdropEngine(chrome.backdropCanvas).then(() => {
        lastTime = -1;
        lastPerfNow = performance.now();
      });
    }

    function draw() {
      if (!player || player.paused || document.hidden || motion.matches) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastPerfNow) / 1000));
      lastPerfNow = now;
      const time = player.currentTime;
      if (time !== lastTime) {
        lastTime = time;
        const song = currentSong(time);
        syncEra(song);
        const rhythm = rhythmAt(song, time);
        applyRhythmFrame(chrome, haloRef.current, targets, song, time, rhythm, dt);
        stageListenerRef.current?.(time, song);
      }
      frame = requestAnimationFrame(draw);
    }

    function syncLoop() {
      cancelAnimationFrame(frame);
      if (motion.matches || document.hidden) {
        targets = [];
        clearAllRhythm(chrome, haloRef.current, touched);
        if (motion.matches) stageListenerRef.current?.(0, currentSong(0));
        lastTime = -1;
      } else {
        rebuildTargets();
        draw();
      }
    }

    const onTimeUpdate = () => {
      if (!player) return;
      syncEra(currentSong(player.currentTime));
    };

    const appRoot = document.getElementById('root');
    const observer =
      appRoot && typeof MutationObserver !== 'undefined'
        ? new MutationObserver(scheduleRebuild)
        : null;
    observer?.observe(appRoot!, { childList: true, subtree: true });

    player.addEventListener('timeupdate', onTimeUpdate);
    motion.addEventListener('change', syncLoop);
    document.addEventListener('visibilitychange', syncLoop);
    window.addEventListener('resize', scheduleRebuild, { passive: true });
    window.addEventListener('scroll', scheduleScrollRebuild, { capture: true, passive: true });
    syncLoop();

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(refreshFrame);
      if (scrollTimer) clearTimeout(scrollTimer);
      observer?.disconnect();
      player.removeEventListener('timeupdate', onTimeUpdate);
      motion.removeEventListener('change', syncLoop);
      document.removeEventListener('visibilitychange', syncLoop);
      window.removeEventListener('resize', scheduleRebuild);
      window.removeEventListener('scroll', scheduleScrollRebuild, { capture: true });
      delete root.dataset.music;
      delete root.dataset.musicEra;
      delete root.dataset.musicMotion;
      clearAllRhythm(chrome, haloRef.current, touched);
    };
  }, [state]);

  async function toggle() {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) {
      player.pause();
      return;
    }

    hiddenRef.current = false;
    setHidden(false);
    setState('loading');
    try {
      if (player.error) player.load();
      player.volume = 0.45;
      await player.play();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setState('paused');
      setStatusMessage({ kind: 'error', text: '배경음악을 재생할 수 없어요. 잠시 후 다시 시도해 주세요.' });
    }
  }

  return (
    <>
      <audio
        ref={audio}
        src={`${import.meta.env.BASE_URL}audio/rescene-medley.m4a`}
        preload="none"
        loop
        onPlaying={(event) => {
          if (!hiddenRef.current) setStageAudio(event.currentTarget);
          setState('playing');
        }}
        onPause={() => setState('paused')}
        onEnded={() => setState('paused')}
        onWaiting={() => { if (!audio.current?.paused) setState('loading'); }}
        onError={() => setState('paused')}
      />
      {stageAudio && (
        <MiniStage
          audio={stageAudio}
          visible={active && !hidden}
          onHide={hideStage}
          onExited={removeStage}
          onRegisterFrame={registerStageListener}
        />
      )}
      <button
        type="button"
        onClick={toggle}
        className="music-toggle"
        aria-label="리센느 메들리 배경음악"
        aria-pressed={active}
        aria-busy={state === 'loading'}
        title={active ? '배경음악 일시정지' : '리센느 메들리 재생'}
      >
        <span ref={haloRef} className="music-halo" aria-hidden="true" />
        {state === 'loading' ? <Loader2 className="animate-spin" /> : active ? <Pause /> : <Music2 />}
      </button>
    </>
  );
}
