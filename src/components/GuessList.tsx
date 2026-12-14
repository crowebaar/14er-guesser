import type { GuessResult } from '../types';
import { COMPASS_ARROW } from '../lib/geo';
import { MAX_GUESSES } from '../lib/game';

const TREND = {
  warmer: { label: '🔥 Warmer', cls: 'badge--warm' },
  colder: { label: '❄️ Colder', cls: 'badge--cold' },
  same: { label: '➖ Same', cls: 'badge--same' },
} as const;

export function GuessList({ results }: { results: readonly GuessResult[] }) {
  const empty = Math.max(0, MAX_GUESSES - results.length);
  return (
    <ol className="guess-list" aria-label="Your guesses">
      {results.map((r, i) => (
        <li key={r.peakId} className={`guess-row${r.correct ? ' guess-row--correct' : ''}`}>
          <span className="guess-row__n">{i + 1}</span>
          <span className="guess-row__name">{r.name}</span>
          {r.correct ? (
            <span className="guess-row__hit">🎯 Summit!</span>
          ) : (
            <>
              <span className="guess-row__dist">
                {r.distanceMi.toFixed(1)} mi{' '}
                <span className="guess-row__dir" title={`Bearing ${r.bearingDeg.toFixed(0)}° from ${r.name}`}>
                  <span className="guess-row__arrow" aria-hidden="true">{COMPASS_ARROW[r.compass]}</span> {r.compass}
                </span>
              </span>
              {r.trend && <span className={`badge ${TREND[r.trend].cls}`}>{TREND[r.trend].label}</span>}
            </>
          )}
        </li>
      ))}
      {Array.from({ length: empty }, (_, i) => (
        <li key={`empty-${i}`} className="guess-row guess-row--empty" aria-hidden="true">
          <span className="guess-row__n">{results.length + i + 1}</span>
        </li>
      ))}
    </ol>
  );
}
