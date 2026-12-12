import { Loader2, Music2, Pause } from 'lucide-react';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MiniStage } from './MiniStage';
import { useStudioStore } from '../store/useStudioStore';

export function BackgroundMusic({ host }: { host: HTMLDivElement | null }) {
  const [hidden, setHidden] = useState(false);
  const [playing, setPlaying] = useState<HTMLAudioElement | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<'paused' | 'loading' | 'playing'>('paused');
  const setStatusMessage = useStudioStore((store) => store.setStatusMessage);
  const active = state !== 'paused';

  async function toggle() {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) {
      player.pause();
      return;
    }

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
        onPlaying={(event) => { setPlaying(event.currentTarget); setState('playing'); }}
        onPause={() => setState('paused')}
        onWaiting={() => { if (!audio.current?.paused) setState('loading'); }}
        onError={() => setState('paused')}
      />
      {host && playing && active && !hidden && createPortal(
        <MiniStage audio={playing} onHide={() => setHidden(true)} />, host,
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
        {state === 'loading' ? <Loader2 className="animate-spin" /> : active ? <Pause /> : <Music2 />}
      </button>
    </>
  );
}
