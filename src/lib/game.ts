import type { GuessResult, Peak, Stage } from '../types';
import { haversineMi, initialBearingDeg, toCompass } from './geo';

export const MAX_GUESSES = 5;

/** Round to 1 dp first so the warmer/colder verdict matches what the player reads. */
const round1 = (n: number) => Math.round(n * 10) / 10;

export function evaluateGuesses(guesses: readonly Peak[], mystery: Peak): GuessResult[] {
  const results: GuessResult[] = [];
  guesses.forEach((g, i) => {
    const correct = g.id === mystery.id;
    const distanceMi = correct ? 0 : round1(haversineMi(g.coordinates, mystery.coordinates));
    const bearingDeg = correct ? 0 : initialBearingDeg(g.coordinates, mystery.coordinates);
    let trend: GuessResult['trend'] = null;
    if (i > 0) {
      const prev = results[i - 1].distanceMi;
      trend = distanceMi < prev ? 'warmer' : distanceMi > prev ? 'colder' : 'same';
    }
    results.push({ peakId: g.id, name: g.name, correct, distanceMi, bearingDeg, compass: toCompass(bearingDeg), trend });
  });
  return results;
}

/** Stage n is shown while the player is making guess n (i.e. after n-1 wrong guesses). */
export function stageFor(wrongGuesses: number): Stage {
  return Math.min(MAX_GUESSES, wrongGuesses + 1) as Stage;
}
