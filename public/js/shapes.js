// Straight lines and shapes. Each becomes an ordinary pen stroke, so undo, fill and everyone's screens treat it like one.
export const SHAPES = ['line', 'rect', 'oval', 'triangle'];

/** The points for a shape dragged from one spot to another. even (holding Shift) gives squares, circles and neat angles. */
export function shapePoints(kind, x0, y0, x1, y1, even = false) {
  let dx = x1 - x0, dy = y1 - y0;
  if (kind === 'line') {
    const long = Math.hypot(dx, dy), step = even ? Math.PI / 4 : Math.PI / 2;
    const angle = Math.atan2(dy, dx), near = Math.round(angle / step) * step;
    // Almost level or upright lines are pulled straight, since that is hard to do with a finger.
    if (even || Math.abs(angle - near) < 0.06) { dx = Math.cos(near) * long; dy = Math.sin(near) * long; }
    return [x0, y0, x0 + dx, y0 + dy].map(Math.round);
  }
  if (even) { const s = Math.min(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx) * s; dy = Math.sign(dy) * s; }
  const x = x0 + dx, y = y0 + dy;
  if (kind === 'oval') {
    // Points land on whole pixels, so a small circle needs fewer of them or it looks lumpy. The pen curves between them.
    const n = 4 * Math.min(18, Math.max(4, Math.round((Math.abs(dx) + Math.abs(dy)) / 50)));
    return Array.from({ length: n + 1 }, (_, i) => {
      const a = i / n * Math.PI * 2;
      return [x0 + dx / 2 * (1 + Math.cos(a)), y0 + dy / 2 * (1 + Math.sin(a))];
    }).flat().map(Math.round);
  }
  const corners = kind === 'rect' ? [[x0, y0], [x, y0], [x, y], [x0, y]] : [[x0 + dx / 2, y0], [x, y], [x0, y]];
  // The pen rounds off corners unless a point is there twice.
  return [...corners, corners[0]].flatMap((c, i) => (i && i < corners.length ? [c, c] : [c])).flat().map(Math.round);
}
