import confetti from 'canvas-confetti';

/** Summit celebration: two side cannons then a centre burst. Skipped for reduced motion. */
export function celebrate(): void {
  const base = { disableForReducedMotion: true, zIndex: 50, ticks: 260, colors: ['#5fd38d', '#6cc4ff', '#ffd166', '#ffffff', '#ff8a4c'] };
  confetti({ ...base, particleCount: 70, angle: 60, spread: 60, origin: { x: 0, y: 0.75 } });
  confetti({ ...base, particleCount: 70, angle: 120, spread: 60, origin: { x: 1, y: 0.75 } });
  window.setTimeout(() => confetti({ ...base, particleCount: 120, spread: 100, startVelocity: 38, origin: { x: 0.5, y: 0.35 } }), 350);
}
