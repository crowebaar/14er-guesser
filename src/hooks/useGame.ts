import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameMode, GameStatus, Peak } from '../types';
import { PEAKS, PEAKS_BY_ID } from '../lib/peaks';
import { dailyPeak, localDateKey, randomPeak } from '../lib/daily';
import { evaluateGuesses, MAX_GUESSES, stageFor } from '../lib/game';
import { effectiveStreak, load, recordCompletion, save, type Persisted } from '../lib/storage';

interface Round {
  mode: GameMode;
  date: string;
  mysteryId: string;
  guesses: string[];
  status: GameStatus;
}

function dailyRound(persisted: Persisted, date: string): Round {
  const mystery = dailyPeak(PEAKS, date);
  const rec = persisted.daily[date];
  // Ignore a stored record if the rotation changed under it (e.g. new peak list).
  if (rec && rec.peakId === mystery.id) {
    return { mode: 'daily', date, mysteryId: mystery.id, guesses: rec.guesses.filter((g) => PEAKS_BY_ID.has(g)), status: rec.status };
  }
  return { mode: 'daily', date, mysteryId: mystery.id, guesses: [], status: 'playing' };
}

function practiceRound(date: string, excludeId?: string): Round {
  return { mode: 'practice', date, mysteryId: randomPeak(PEAKS, excludeId).id, guesses: [], status: 'playing' };
}

export function useGame() {
  const [persisted, setPersisted] = useState<Persisted>(load);
  const [round, setRound] = useState<Round>(() => dailyRound(persisted, localDateKey()));
  const persistedRef = useRef(persisted);
  persistedRef.current = persisted;

  const mystery: Peak = PEAKS_BY_ID.get(round.mysteryId)!;
  const guessedPeaks = useMemo(() => round.guesses.map((id) => PEAKS_BY_ID.get(id)!), [round.guesses]);
  const results = useMemo(() => evaluateGuesses(guessedPeaks, mystery), [guessedPeaks, mystery]);
  const wrong = results.filter((r) => !r.correct).length;
  const revealed = round.status !== 'playing';
  const stage = stageFor(wrong);

  const submitGuess = useCallback(
    (peakId: string) => {
      const r = round;
      if (r.status !== 'playing' || r.guesses.includes(peakId) || !PEAKS_BY_ID.has(peakId)) return;
      const guesses = [...r.guesses, peakId];
      const status: GameStatus = peakId === r.mysteryId ? 'won' : guesses.length >= MAX_GUESSES ? 'lost' : 'playing';
      setRound({ ...r, guesses, status });
      if (r.mode === 'daily') {
        const np: Persisted = { ...persisted, daily: { ...persisted.daily, [r.date]: { peakId: r.mysteryId, guesses, status } } };
        if (status !== 'playing') np.stats = recordCompletion(persisted.stats, r.date, status === 'won', guesses.length);
        save(np, r.date);
        setPersisted(np);
      }
    },
    [round, persisted],
  );

  const setMode = useCallback((mode: GameMode) => {
    setRound((r) => {
      if (r.mode === mode) return r;
      const date = localDateKey();
      return mode === 'daily' ? dailyRound(persistedRef.current, date) : practiceRound(date, dailyPeak(PEAKS, date).id);
    });
  }, []);

  const nextPractice = useCallback(() => {
    setRound((r) => practiceRound(localDateKey(), r.mysteryId));
  }, []);

  // Roll the daily puzzle over at local midnight if the tab stays open / is resumed.
  useEffect(() => {
    const check = () => {
      const today = localDateKey();
      setRound((r) => (r.mode === 'daily' && r.date !== today ? dailyRound(persistedRef.current, today) : r));
    };
    const id = window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  const today = localDateKey();
  return {
    mode: round.mode,
    date: round.date,
    mystery,
    guessedIds: round.guesses,
    results,
    status: round.status,
    stage,
    revealed,
    stats: persisted.stats,
    currentStreak: effectiveStreak(persisted.stats, today),
    submitGuess,
    setMode,
    nextPractice,
  };
}

export type Game = ReturnType<typeof useGame>;
