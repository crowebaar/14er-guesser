import { useEffect, useState } from 'react';
import type { GameMode, GameStatus, GuessResult, Peak } from '../types';
import type { Stats } from '../lib/storage';
import { MAX_GUESSES } from '../lib/game';
import { buildShareText, copyText } from '../lib/share';

interface Props {
  mode: GameMode;
  date: string;
  status: GameStatus;
  mystery: Peak;
  results: readonly GuessResult[];
  stats: Stats;
  currentStreak: number;
  onNextPractice: () => void;
}

function useCountdown(): string {
  const calc = () => {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const s = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  };
  const [t, setT] = useState(calc);
  useEffect(() => {
    const id = window.setInterval(() => setT(calc()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return t;
}

function fmtCoord(v: number, pos: string, neg: string) {
  return `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`;
}

export function SummaryCard({ mode, date, status, mystery, results, stats, currentStreak, onNextPractice }: Props) {
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle');
  const countdown = useCountdown();
  const won = status === 'won';
  const maxDist = Math.max(1, ...stats.distribution);
  const winPct = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;

  const share = async () => {
    const text = buildShareText({ mode, date, status, results, url: window.location.origin + window.location.pathname });
    setCopied((await copyText(text)) ? 'ok' : 'fail');
    window.setTimeout(() => setCopied('idle'), 2200);
  };

  return (
    <section className={`summary ${won ? 'summary--won' : 'summary--lost'}`} aria-live="polite">
      <header className="summary__head">
        <p className="summary__kicker">{won ? `Summited in ${results.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES} — the mountain wins today`}</p>
        <h2 className="summary__peak">{mystery.name}</h2>
        <p className="summary__meta">
          {mystery.range} Range · {mystery.ranked ? 'ranked' : 'unranked'} 14er ·{' '}
          {fmtCoord(mystery.coordinates.lat, 'N', 'S')}, {fmtCoord(mystery.coordinates.lon, 'E', 'W')}
        </p>
      </header>

      <div className="summary__actions">
        <button className="btn btn--primary" onClick={share}>
          {copied === 'ok' ? 'Copied!' : copied === 'fail' ? 'Copy failed' : 'Share Results'}
        </button>
        {mode === 'practice' ? (
          <button className="btn" onClick={onNextPractice}>Next practice peak →</button>
        ) : (
          <span className="summary__next">Next peak in <strong>{countdown}</strong></span>
        )}
      </div>

      {mode === 'daily' && (
        <div className="stats">
          <dl className="stats__grid">
            <div><dt>Played</dt><dd>{stats.played}</dd></div>
            <div><dt>Win %</dt><dd>{winPct}</dd></div>
            <div><dt>Streak</dt><dd>{currentStreak}</dd></div>
            <div><dt>Max</dt><dd>{stats.maxStreak}</dd></div>
          </dl>
          <h3 className="stats__title">Guess distribution</h3>
          <ol className="dist" aria-label="Wins by number of guesses">
            {stats.distribution.map((n, i) => (
              <li key={i} className="dist__row">
                <span className="dist__label">{i + 1}</span>
                <span className="dist__track">
                  <span
                    className={`dist__bar${won && results.length === i + 1 ? ' is-today' : ''}`}
                    style={{ width: `${Math.max(8, (n / maxDist) * 100)}%` }}
                  >{n}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
