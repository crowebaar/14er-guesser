import type { GameMode, GameStatus, GuessResult } from '../types';
import { COMPASS_EMOJI } from './geo';
import { MAX_GUESSES } from './game';

const TREND_EMOJI = { warmer: '🔥', colder: '❄️', same: '➖' } as const;

/** Spoiler-free: no peak names, no distances, only direction and trend. */
export function buildShareText(opts: {
  mode: GameMode;
  date: string;
  status: GameStatus;
  results: readonly GuessResult[];
  url?: string;
}): string {
  const { mode, date, status, results, url } = opts;
  const score = status === 'won' ? `${results.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
  const title = mode === 'daily' ? `14er Guesser ${date}` : '14er Guesser (practice)';
  const lines = results.map((r) =>
    r.correct ? '🏔️ Summit!' : [COMPASS_EMOJI[r.compass], r.trend ? TREND_EMOJI[r.trend] : ''].join(' ').trim(),
  );
  return [`${title} — ${score}`, ...lines, url].filter(Boolean).join('\n');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall back below */ }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch { ok = false; }
  ta.remove();
  return ok;
}
