/*
 * Marker and label placement for the drawn maps. Points closer than `mergePx` become one
 * marker (labels joined with " · "); then each label takes the first of right, left, above,
 * below (or above/below running to one side) that stays inside the map and clear of every marker and label already placed.
 * A label that fits nowhere is left out; its marker still shows and can be tapped.
 */
export interface MapPoint {
  id: string;
  label: string;
  x: number;
  y: number;
}
export interface Marker {
  ids: string[];
  label: string;
  x: number;
  y: number;
  text: { x: number; y: number; anchor: 'start' | 'end' | 'middle' } | null;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function layoutMarkers(
  points: readonly MapPoint[],
  width: number,
  height: number,
  { mergePx = 12, charPx = 5.6, lineH = 13, margin = 4 } = {},
): Marker[] {
  const groups: { ids: string[]; labels: string[]; xs: number[]; ys: number[] }[] = [];
  for (const p of points) {
    const g = groups.find((g) =>
      g.xs.some((x, i) => Math.hypot(x - p.x, g.ys[i]! - p.y) < mergePx),
    );
    if (g) {
      g.ids.push(p.id);
      if (!g.labels.includes(p.label)) g.labels.push(p.label);
      g.xs.push(p.x);
      g.ys.push(p.y);
    } else groups.push({ ids: [p.id], labels: [p.label], xs: [p.x], ys: [p.y] });
  }
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const markers: Marker[] = groups.map((g) => ({
    ids: g.ids,
    label: g.labels.join(' · '),
    x: mean(g.xs),
    y: mean(g.ys),
    text: null,
  }));
  // Every dot is an obstacle; then the labels, placed from left to right.
  const taken: Box[] = markers.map((m) => ({ x0: m.x - 6, y0: m.y - 6, x1: m.x + 6, y1: m.y + 6 }));
  for (const m of [...markers].sort((a, b) => a.x - b.x)) {
    const w = m.label.length * charPx;
    const tries: { box: Box; text: NonNullable<Marker['text']> }[] = [
      {
        box: { x0: m.x + 9, y0: m.y - lineH / 2, x1: m.x + 9 + w, y1: m.y + lineH / 2 },
        text: { x: m.x + 9, y: m.y + 4, anchor: 'start' },
      },
      {
        box: { x0: m.x - 9 - w, y0: m.y - lineH / 2, x1: m.x - 9, y1: m.y + lineH / 2 },
        text: { x: m.x - 9, y: m.y + 4, anchor: 'end' },
      },
      {
        box: { x0: m.x - w / 2, y0: m.y - 9 - lineH, x1: m.x + w / 2, y1: m.y - 9 },
        text: { x: m.x, y: m.y - 12, anchor: 'middle' },
      },
      {
        box: { x0: m.x - w / 2, y0: m.y + 9, x1: m.x + w / 2, y1: m.y + 9 + lineH },
        text: { x: m.x, y: m.y + 19, anchor: 'middle' },
      },
      // Above or below, running to one side, for points near an edge.
      ...([-1, 1] as const).flatMap((dy) =>
        (['end', 'start'] as const).map((anchor) => {
          const x0 = anchor === 'end' ? m.x + 4 - w : m.x - 4;
          const y0 = dy < 0 ? m.y - 9 - lineH : m.y + 9;
          return {
            box: { x0, y0, x1: x0 + w, y1: y0 + lineH },
            text: { x: anchor === 'end' ? m.x + 4 : m.x - 4, y: y0 + lineH - 3, anchor },
          };
        }),
      ),
    ];
    const own = taken.findIndex((b) => b.x0 === m.x - 6 && b.y0 === m.y - 6);
    const others = taken.filter((_, i) => i !== own);
    const fit = tries.find(
      ({ box }) =>
        box.x0 >= margin &&
        box.y0 >= margin &&
        box.x1 <= width - margin &&
        box.y1 <= height - margin &&
        !others.some((b) => hit(b, box)),
    );
    if (fit) {
      m.text = fit.text;
      taken.push(fit.box);
    }
  }
  return markers;
}
