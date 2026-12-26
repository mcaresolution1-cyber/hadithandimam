import { describe, expect, it } from 'vitest';
import { layoutMarkers } from './map-layout';

describe('map labels', () => {
  it('merges points that would overlap and joins their labels', () => {
    const m = layoutMarkers(
      [
        { id: 'a', label: 'Karbala', x: 100, y: 100 },
        { id: 'b', label: 'Karbala', x: 102, y: 101 },
        { id: 'c', label: 'Najaf', x: 200, y: 160 },
      ],
      360,
      260,
    );
    expect(m).toHaveLength(2);
    expect(m[0]).toMatchObject({ ids: ['a', 'b'], label: 'Karbala' });
  });

  it('keeps labels inside the map and off each other', () => {
    const m = layoutMarkers(
      [
        { id: 'a', label: 'Masjid al-Haram', x: 340, y: 100 },
        { id: 'b', label: 'Mina', x: 300, y: 100 },
      ],
      360,
      260,
    );
    for (const x of m) expect(x.text).not.toBeNull();
    // The one by the right edge writes its label to the left or above, not off the map.
    expect(m.find((x) => x.ids[0] === 'a')!.text!.anchor).not.toBe('start');
  });
});
