import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { currentSong, danceAt } from './stageDance';
import './MiniStage.css';

const animals = ['pup', 'cat', 'bunny', 'bear', 'chick'] as const;

function Doll({ animal }: { animal: typeof animals[number] }) {
  return (
    <svg className={animal} viewBox="0 0 72 88" fill="var(--fur)" stroke="var(--thread)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <ellipse className="floor" cx="36" cy="82" rx="21" ry="3" stroke="none" fill="currentColor" opacity=".13" />
      <g className="dance">
        <ellipse cx="27" cy="75" rx="7" ry="5" />
        <ellipse cx="45" cy="75" rx="7" ry="5" />
        <path d="M25 50 Q11 76 36 75 Q61 76 47 50Z" fill="var(--coat)" />
        <path d="M23 68 Q36 74 49 68" stroke="white" strokeWidth="1.5" strokeDasharray="2 3" fill="none" />
        <circle cx="36" cy="63" r="2.6" fill="white" strokeWidth="1.5" />
        <g>
          {animal === 'chick' && <path d="M35 27Q24 13 34 17L37 21Q48 12 40 28Z" />}
          {[-1, 1].map(side => (
            <g key={side} transform={`translate(36 0) scale(${side} 1)`}>
              {animal === 'bear' && <circle cx="16" cy="27" r="8" />}
              {animal === 'cat' && <path d="M6 27L19 16Q23 14 21 38Z" />}
              {animal === 'bunny' && <rect x="4" y="9" width="12" height="27" rx="6" transform="rotate(12 10 30)" />}
            </g>
          ))}
          <path d="M13 40Q13 23 36 23T59 40Q60 57 36 57T13 40Z" />
          {animal === 'pup' && <path d="M22 27Q16 18 8 37Q5 49 14 47Q22 45 22 27M50 27Q56 18 64 37Q67 49 58 47Q50 45 50 27" fill="peru" />}
          <path d="M18 44Q21 53 36 53T54 44" fill="none" strokeDasharray="1 3" strokeWidth="1" opacity=".45" />
          <path d="M21 45h4m22 0h4" stroke="salmon" strokeWidth="4" opacity=".7" />
          {animal === 'bear' && <ellipse cx="36" cy="45" rx="8" ry="6" fill="bisque" stroke="none" />}
          <g fill="var(--thread)" stroke="none">
            <circle cx="27" cy="39" r="2.5"/><circle cx="45" cy="39" r="2.5"/>
          </g>
          {animal === 'chick' ? <path d="M31 44L36 41L41 44L36 48Z" fill="orange" /> :
            <path d="M34 42H38L36 44ZM36 44Q32 49 31 45M36 44Q40 49 41 45" fill="none" strokeWidth="1.7" />}
        </g>
        <circle cx="22" cy="61" r="4.5" />
        <circle cx="50" cy="61" r="4.5" />
      </g>
    </svg>
  );
}

// Move each plush as one piece. Leave the shadow on the ground.
function bindDoll(svg: SVGSVGElement, index: number) {
  const body = svg.querySelector('.dance')!;
  const shadow = svg.querySelector('.floor')!;
  return (time: number, song: ReturnType<typeof currentSong>) => {
    const { x, y, angle } = danceAt(song, time, index - 2);
    body.setAttribute('transform', `translate(${36 + x} ${47 + y}) rotate(${angle}) scale(.87) translate(-36 -47)`);
    shadow.setAttribute('cx', String(36 + x));
    shadow.setAttribute('rx', String(18 + y * .45));
  };
}

interface MiniStageProps {
  audio: HTMLAudioElement;
  visible: boolean;
  onHide: () => void;
  onExited: () => void;
}

export function MiniStage({ audio, visible, onHide, onExited }: MiniStageProps) {
  const group = useRef<HTMLSpanElement>(null);
  const [song, setSong] = useState(() => currentSong(audio.currentTime));

  useLayoutEffect(() => {
    if (visible) return;
    // Wait only for transitions that actually started, including a partial reversal.
    const transitions = group.current!.getAnimations({ subtree: true });
    let cancelled = false;
    Promise.allSettled(transitions.map(t => t.finished)).then(() => {
      if (!cancelled) onExited();
    });
    return () => { cancelled = true; };
  }, [visible, onExited]);

  useEffect(() => {
    const stage = group.current!;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dancers = Array.from(stage.querySelectorAll('svg'), bindDoll);
    let frame = 0;
    let last = -1;
    function draw() {
      const time = audio.currentTime;
      if (time !== last) {
        last = time;
        const track = currentSong(time);
        for (const dance of dancers) dance(time, track);
      }
      frame = requestAnimationFrame(draw);
    }
    function syncMotion() {
      cancelAnimationFrame(frame);
      if (motion.matches) {
        for (const dance of dancers) dance(0, currentSong(0));
        last = -1;
      } else {
        draw();
      }
    }
    const syncSong = () => setSong(currentSong(audio.currentTime));
    audio.addEventListener('timeupdate', syncSong);
    motion.addEventListener('change', syncMotion);
    syncMotion();
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', syncMotion);
      audio.removeEventListener('timeupdate', syncSong);
    };
  }, [audio]);

  return (
    <button
      type="button"
      className="mini-stage"
      disabled={!visible}
      aria-hidden={!visible}
      onClick={onHide}
      aria-label={`리센느 ${song.title} 재생 중, 인형 숨기기`}
      title={`RESCENE · ${song.title} — 인형 숨기기`}
    >
      <span className="stage-song">
        <span>RESCENE</span>
        <strong>{song.title}</strong>
      </span>
      <span ref={group} className="stage-dolls" aria-hidden="true">
        {animals.map(animal => <Doll key={animal} animal={animal} />)}
      </span>
      <X className="stage-close" size={14} aria-hidden="true" />
    </button>
  );
}
