import { useEffect, useRef, useState } from 'react';
import { useGame } from './hooks/useGame';
import { GameMap } from './components/GameMap';
import { GuessInput } from './components/GuessInput';
import { GuessList } from './components/GuessList';
import { SummaryCard } from './components/SummaryCard';
import { HowToPlay } from './components/HowToPlay';
import { MAX_GUESSES } from './lib/game';
import { STAGE_BLURB } from './map/stages';
import { celebrate } from './lib/celebrate';

const SEEN_HELP = '14er-guesser:seen-help';

function firstVisit(): boolean {
  try {
    if (localStorage.getItem(SEEN_HELP)) return false;
    localStorage.setItem(SEEN_HELP, '1');
    return true;
  } catch {
    return false;
  }
}

export default function App() {
  const game = useGame();
  const [help, setHelp] = useState(firstVisit);

  // Confetti only on the live transition to a win, not when a finished day is reloaded.
  // (Keyed by round, so switching to an already-won daily doesn't count as a fresh win.)
  const roundKey = `${game.mode}:${game.date}:${game.mystery.id}`;
  const prev = useRef({ roundKey, status: game.status });
  useEffect(() => {
    if (prev.current.roundKey === roundKey && prev.current.status === 'playing' && game.status === 'won') celebrate();
    prev.current = { roundKey, status: game.status };
  }, [roundKey, game.status]);

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="topbar__title">
          <span aria-hidden="true">▲</span> 14er Guesser
        </h1>
        <div className="topbar__controls">
          <label className="toggle" title="Practice Mode (Random Peak)">
            <input
              type="checkbox"
              checked={game.mode === 'practice'}
              onChange={(e) => game.setMode(e.target.checked ? 'practice' : 'daily')}
            />
            <span className="toggle__track" aria-hidden="true"><span className="toggle__thumb" /></span>
            <span className="toggle__label">Practice</span>
          </label>
          <button className="icon-btn" onClick={() => setHelp(true)} aria-label="How to play">?</button>
        </div>
      </header>

      <main className="layout">
        <GameMap peak={game.mystery} stage={game.stage} status={game.status} />

        <aside className="panel">
          <div className="panel__status">
            <span className="pill">{game.mode === 'daily' ? game.date : 'Practice · random peak'}</span>
            {game.revealed ? (
              <span className="panel__stage">Round complete</span>
            ) : (
              <span className="panel__stage">
                Stage {game.stage}/{MAX_GUESSES} · <span className="muted">{STAGE_BLURB[game.stage]}</span>
              </span>
            )}
          </div>

          {!game.revealed && (
            <GuessInput
              guessedIds={game.guessedIds}
              disabled={game.revealed}
              onGuess={game.submitGuess}
              remaining={MAX_GUESSES - game.guessedIds.length}
            />
          )}

          {game.revealed && (
            <SummaryCard
              mode={game.mode}
              date={game.date}
              status={game.status}
              mystery={game.mystery}
              results={game.results}
              stats={game.stats}
              currentStreak={game.currentStreak}
              onNextPractice={game.nextPractice}
            />
          )}

          <GuessList results={game.results} />
        </aside>
      </main>

      <HowToPlay open={help} onClose={() => setHelp(false)} />
    </div>
  );
}
