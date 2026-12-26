import { describe, expect, it } from 'vitest';
import { HAJJ_SITES, MEQATS, SHRINES, distanceKm, mapsHref, project } from './holy-places';

describe('holy places', () => {
  it('every place has a Wikidata id, coordinates and three names', () => {
    for (const p of [...SHRINES, ...Object.values(HAJJ_SITES), ...MEQATS]) {
      expect(p.wikidata).toMatch(/^Q\d+$/);
      expect(Math.abs(p.lat)).toBeLessThan(90);
      expect(p.name.en && p.name.ur && p.name.ar).toBeTruthy();
    }
  });

  it('measures distances on the globe', () => {
    const najaf = SHRINES.find((p) => p.id === 'imam-ali')!;
    const karbala = SHRINES.find((p) => p.id === 'imam-husayn')!;
    // Najaf to Karbala is about 77 km in a straight line.
    expect(distanceKm(najaf.lat, najaf.lng, karbala.lat, karbala.lng)).toBeGreaterThan(70);
    expect(distanceKm(najaf.lat, najaf.lng, karbala.lat, karbala.lng)).toBeLessThan(85);
    const { haram, arafat } = HAJJ_SITES;
    // Rule 149: ʿArafat is "about twelve miles from Makkah" (about 19 km by road).
    expect(distanceKm(haram.lat, haram.lng, arafat.lat, arafat.lng)).toBeGreaterThan(15);
    expect(distanceKm(haram.lat, haram.lng, arafat.lat, arafat.lng)).toBeLessThan(25);
  });

  it('projects with north up and east to the right', () => {
    const { at } = project([HAJJ_SITES.haram, HAJJ_SITES.arafat], 300, 200);
    const h = at(HAJJ_SITES.haram);
    const a = at(HAJJ_SITES.arafat);
    expect(a.x).toBeGreaterThan(h.x); // ʿArafat is east of Makkah
    expect(a.y).toBeGreaterThan(h.y); // and a little south
  });

  it('links to the place on OpenStreetMap', () => {
    expect(mapsHref({ lat: 21.4225, lng: 39.826111 })).toContain('mlat=21.42250&mlon=39.82611');
  });
});
