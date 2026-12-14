import { useState } from 'react';
import { useGame } from './hooks/useGame';
import { GameMap } from './components/GameMap';
import { GuessInput } from './components/GuessInput';
import { GuessList } from './components/GuessList';
import { SummaryCard } from './components/SummaryCard';
import { HowToPlay } from './components/HowToPlay';
import { MAX_GUESSES } from './lib/game';
import { STAGE_BLURB } from './map/stages';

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
        <GameMap peak={game.mystery} stage={game.stage} revealed={game.revealed} />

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
