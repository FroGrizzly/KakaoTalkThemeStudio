import { memo } from 'react';
import type { RhythmTier } from './stageDance';

interface RhythmTextProps {
  text: string | number;
  tier?: Extract<RhythmTier, 'title' | 'body'>;
  className?: string;
}

/**
 * Renders accessible text whose individual characters subtly ripple to the music BPM
 * when background music is playing. Screen readers read the intact `sr-only` string,
 * while visual characters stay grouped by word so Korean `keep-all` wrapping is preserved.
 */
export const RhythmText = memo(function RhythmText({ text, tier = 'body', className }: RhythmTextProps) {
  const raw = String(text);
  const tokens = raw.split(/(\s+)/);
  let charIndex = 0;

  return (
    <span className={className ? `rhythm-text ${className}` : 'rhythm-text'}>
      <span className="sr-only">{raw}</span>
      <span aria-hidden="true">
        {tokens.map((token, tokenIdx) => {
          if (!token) return null;
          if (/^\s+$/.test(token)) {
            charIndex += token.length;
            return (
              <span key={tokenIdx} className="rhythm-space">
                {token}
              </span>
            );
          }
          const chars = Array.from(token);
          const start = charIndex;
          charIndex += chars.length;
          // Short words stay grouped to preserve natural Korean word-break; long tokens (IDs/URLs) wrap freely.
          const keepWord = chars.length <= 12;
          const nodes = chars.map((char, offset) => (
            <span
              key={offset}
              className="rhythm-char"
              data-rhythm-char={start + offset}
              data-rhythm-tier={tier}
            >
              {char}
            </span>
          ));
          return keepWord ? (
            <span key={tokenIdx} className="rhythm-word">
              {nodes}
            </span>
          ) : (
            <span key={tokenIdx}>{nodes}</span>
          );
        })}
      </span>
    </span>
  );
});
