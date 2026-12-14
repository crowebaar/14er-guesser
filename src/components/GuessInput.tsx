import { useId, useMemo, useRef, useState } from 'react';
import { PEAKS } from '../lib/peaks';
import { searchPeaks } from '../lib/search';

interface Props {
  guessedIds: readonly string[];
  disabled: boolean;
  onGuess: (peakId: string) => void;
  remaining: number;
}

export function GuessInput({ guessedIds, disabled, onGuess, remaining }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const guessed = useMemo(() => new Set(guessedIds), [guessedIds]);
  const hits = useMemo(() => searchPeaks(PEAKS, query, 8), [query]);
  const selectable = hits.filter((h) => !guessed.has(h.peak.id));
  const activeHit = selectable[Math.min(active, selectable.length - 1)];

  const commit = (peakId: string | undefined) => {
    if (!peakId || guessed.has(peakId)) return;
    onGuess(peakId);
    setQuery('');
    setOpen(false);
    setActive(0);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(0, selectable.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      commit(activeHit?.peak.id);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const showList = open && query.trim().length > 0;

  return (
    <form className="guess-input" onSubmit={(e) => { e.preventDefault(); commit(activeHit?.peak.id); }} role="search">
      <div className="guess-input__field">
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder={disabled ? 'Round over' : `Name that 14er… (${remaining} left)`}
          value={query}
          disabled={disabled}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && activeHit ? `${listId}-${activeHit.peak.id}` : undefined}
          aria-label="Guess a Colorado 14er"
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
        />
        <button type="submit" className="btn btn--primary" disabled={disabled || !activeHit}>Guess</button>
      </div>
      {showList && (
        <ul className="guess-input__list" id={listId} role="listbox">
          {hits.length === 0 && <li className="guess-input__empty">No 14er matches “{query}”</li>}
          {hits.map((h) => {
            const isGuessed = guessed.has(h.peak.id);
            const isActive = !isGuessed && h.peak.id === activeHit?.peak.id;
            return (
              <li
                key={h.peak.id}
                id={`${listId}-${h.peak.id}`}
                role="option"
                aria-selected={isActive}
                aria-disabled={isGuessed}
                className={`guess-input__option${isActive ? ' is-active' : ''}${isGuessed ? ' is-guessed' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); commit(h.peak.id); }}
                onMouseEnter={() => !isGuessed && setActive(selectable.indexOf(h))}
              >
                <span>{h.peak.name}</span>
                {h.via && <span className="guess-input__via">{h.via}</span>}
                {isGuessed && <span className="guess-input__tag">guessed</span>}
              </li>
            );
          })}
        </ul>
      )}
    </form>
  );
}
