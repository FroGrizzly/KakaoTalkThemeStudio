import { Loader2, Music2, Pause } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MiniStage, type StageFrameListener } from './MiniStage';
import { charWaveAt, currentSong, rhythmAt, type Song } from './stageDance';
import { useStudioStore } from '../store/useStudioStore';

function applyRhythmNodes(
  halo: HTMLElement | null,
  song: Song,
  time: number,
  pulse: number,
  breath: number,
  sway: number,
  phrase: number,
) {
  const ribbonFill = document.querySelector<HTMLElement>('.rhythm-ribbon-fill');
  const ribbonSheen = document.querySelector<HTMLElement>('.rhythm-ribbon-sheen');
  const orbA = document.querySelector<HTMLElement>('.rhythm-orb-a');
  const orbB = document.querySelector<HTMLElement>('.rhythm-orb-b');
  const brandMark = document.querySelector<HTMLElement>('.brand img');
  const workshopMark = document.querySelector<HTMLElement>('.gallery-toolbar h1 img');
  const rhythmChars = document.querySelectorAll<HTMLElement>('.rhythm-char');

  if (ribbonFill) ribbonFill.style.opacity = (0.28 + pulse * 0.56).toFixed(3);
  if (ribbonSheen) {
    ribbonSheen.style.transform = `translate3d(${(phrase * 120 - 20).toFixed(2)}%, 0, 0)`;
    ribbonSheen.style.opacity = (0.3 + pulse * 0.6).toFixed(3);
  }
  if (orbA) {
    orbA.style.transform = `translate3d(${(sway * 16).toFixed(1)}px, ${(breath * -10).toFixed(1)}px, 0) scale(${(1 + breath * 0.07).toFixed(3)})`;
    orbA.style.opacity = (0.065 + breath * 0.065 + pulse * 0.035).toFixed(3);
  }
  if (orbB) {
    orbB.style.transform = `translate3d(${(-sway * 14).toFixed(1)}px, ${(breath * 8).toFixed(1)}px, 0) scale(${(1 + pulse * 0.06).toFixed(3)})`;
    orbB.style.opacity = (0.05 + pulse * 0.06).toFixed(3);
  }
  if (halo) {
    halo.style.transform = `scale(${(1 + pulse * 0.24).toFixed(3)})`;
    halo.style.opacity = (0.12 + pulse * 0.44).toFixed(3);
  }
  const nod = `translate3d(0, ${(-pulse * 1.8).toFixed(2)}px, 0) rotate(${(sway * 1.5).toFixed(2)}deg)`;
  if (brandMark) brandMark.style.transform = nod;
  if (workshopMark) workshopMark.style.transform = nod;

  for (const el of rhythmChars) {
    const idx = Number(el.dataset.rhythmChar ?? 0);
    const { y, angle, scale } = charWaveAt(song, time, idx);
    el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) rotate(${angle.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
  }
}

function clearRhythmNodes(halo: HTMLElement | null) {
  for (const selector of [
    '.rhythm-ribbon-fill',
    '.rhythm-ribbon-sheen',
    '.rhythm-orb-a',
    '.rhythm-orb-b',
    '.brand img',
    '.gallery-toolbar h1 img',
  ]) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;
    el.style.transform = '';
    el.style.opacity = '';
  }
  for (const el of document.querySelectorAll<HTMLElement>('.rhythm-char')) {
    el.style.transform = '';
  }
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
    if (state !== 'playing' || !player) {
      delete root.dataset.music;
      delete root.dataset.musicMood;
      clearRhythmNodes(haloRef.current);
      return;
    }

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let lastTime = -1;
    let lastMood: Song['mood'] | null = null;

    const syncMood = (song: Song) => {
      if (song.mood !== lastMood) {
        lastMood = song.mood;
        root.dataset.musicMood = song.mood;
      }
    };

    root.dataset.music = 'playing';
    syncMood(currentSong(player.currentTime));

    function draw() {
      if (!player || player.paused || document.hidden || motion.matches) return;
      const time = player.currentTime;
      if (time !== lastTime) {
        lastTime = time;
        const song = currentSong(time);
        syncMood(song);
        const { pulse, breath, sway, phrase } = rhythmAt(song, time);
        applyRhythmNodes(haloRef.current, song, time, pulse, breath, sway, phrase);
        stageListenerRef.current?.(time, song);
      }
      frame = requestAnimationFrame(draw);
    }

    function syncLoop() {
      cancelAnimationFrame(frame);
      if (motion.matches || document.hidden) {
        clearRhythmNodes(haloRef.current);
        if (motion.matches) stageListenerRef.current?.(0, currentSong(0));
        lastTime = -1;
      } else {
        draw();
      }
    }

    const onTimeUpdate = () => {
      if (!player) return;
      syncMood(currentSong(player.currentTime));
    };

    player.addEventListener('timeupdate', onTimeUpdate);
    motion.addEventListener('change', syncLoop);
    document.addEventListener('visibilitychange', syncLoop);
    syncLoop();

    return () => {
      cancelAnimationFrame(frame);
      player.removeEventListener('timeupdate', onTimeUpdate);
      motion.removeEventListener('change', syncLoop);
      document.removeEventListener('visibilitychange', syncLoop);
      delete root.dataset.music;
      delete root.dataset.musicMood;
      clearRhythmNodes(haloRef.current);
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
        src={`${import.meta.env.BASE_URL}audio/rescene-medley.mp3`}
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
