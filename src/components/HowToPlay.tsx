import { useEffect, useRef } from 'react';

export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <h2>How to play</h2>
      <p>Identify today’s Colorado 14er from the terrain around its summit, marked on the map as <strong>Mystery peak</strong>. You get <strong>5 guesses</strong>.</p>
      <p>Each wrong guess adds a clue to the map; earlier clues stay.</p>
      <ol>
        <li><strong>Stage 1:</strong> bare hillshade and contours, tight view.</li>
        <li><strong>Stage 2:</strong> adds 3D terrain — drag (or two-finger drag) to orbit and tilt. It stays on for the rest of the round.</li>
        <li><strong>Stage 3:</strong> adds full-color satellite imagery.</li>
        <li><strong>Stage 4:</strong> adds a wider view with nearby 13ers and mountain passes labelled.</li>
        <li><strong>Stage 5:</strong> adds towns, the other 14ers (neighboring summits included), and roads and trails with their names. Trail names that would give the peak away stay hidden until the round ends.</li>
      </ol>
      <p>Each miss shows the straight-line distance and the compass direction <em>from your guess toward the answer</em>, plus 🔥 warmer / ❄️ colder versus your previous guess.</p>
      <p>When the round ends, the map draws each guess with a line to the answer, and you get a photo, stats and a short story about the mountain.</p>
      <p>A new peak drops at local midnight; all 58 rotate before any repeats.</p>
      <form method="dialog"><button className="btn btn--primary">Let’s climb</button></form>
    </dialog>
  );
}
