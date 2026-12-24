import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  commitBirthYearDraft,
  computeFullAnalysis,
  detectGeometricSha,
  expandBoundsForPoint,
  getAnnualCenterStar,
  getMonthlyCenterStar,
  getPersonalKua,
  headingToDirection,
  parseCompleteBirthYear,
  pointToPalace,
  projectBearingPoint,
  sanitizeYearDraft
} from '../src/engine/fengshui.ts';
import {
  extractTiltCompensatedHeading,
  shortestAngleDelta,
  subscribeStableCompass
} from '../src/engine/compass.ts';

describe('Nine Palace Flying Stars & BaZhai engine', () => {
  const annualCases: Array<[number, number]> = [
    [2024, 3],
    [2025, 2],
    [2026, 1],
    [2027, 9]
  ];

  for (const [year, expectedCenter] of annualCases) {
    it(`computes annual center star for ${year}`, () => {
      assert.equal(getAnnualCenterStar(year), expectedCenter);
    });
  }

  const kuaCases: Array<[number, 'M' | 'F', number]> = [
    [1984, 'M', 7],
    [1984, 'F', 8],
    [1990, 'M', 1],
    [1990, 'F', 8], // Kua 5 maps to 8 for female
    [1994, 'M', 6],
    [1995, 'M', 2], // Kua 5 maps to 2 for male
    [2000, 'M', 9],
    [2000, 'F', 6]
  ];

  for (const [birthYear, gender, expectedKua] of kuaCases) {
    it(`computes personal Kua for ${birthYear} (${gender})`, () => {
      assert.equal(getPersonalKua(birthYear, gender), expectedKua);
    });
  }

  it('flies 2026 annual stars forward along Luo Shu order', () => {
    const analysis = computeFullAnalysis(
      2026,
      12,
      { birthYear: 1994, birthMonth: 11, gender: 'M' },
      { minX: -2, maxX: 2, minZ: -2, maxZ: 2 },
      { door: null, desk: null, window: null },
      0
    );
    const byDir = new Map(analysis.palaces.map((p) => [p.dir, p.annualStar.num]));
    assert.equal(byDir.get('C'), 1);
    assert.equal(byDir.get('NW'), 2);
    assert.equal(byDir.get('W'), 3);
    assert.equal(byDir.get('NE'), 4);
    assert.equal(byDir.get('S'), 5);
    assert.equal(byDir.get('N'), 6);
    assert.equal(byDir.get('SW'), 7);
    assert.equal(byDir.get('E'), 8);
    assert.equal(byDir.get('SE'), 9);
    assert.equal(getMonthlyCenterStar(2026, 12), 7);
  });

  it('detects door clash, no backing, and through-draft geometric Sha', () => {
    const bounds = { minX: -3, maxX: 3, minZ: -3, maxZ: 3 };
    const sha = detectGeometricSha(bounds, {
      door: { x: 0, z: 2.9 },
      desk: { x: 0.1, z: 0 },
      window: { x: 0.2, z: -2.9 }
    });
    const ids = sha.map((s) => s.id).sort();
    assert.deepEqual(ids, ['door_clash', 'no_backing', 'through_draft']);
  });

  it('classifies compass headings and floor coordinates consistently', () => {
    assert.equal(headingToDirection(0), 'N');
    assert.equal(headingToDirection(135), 'SE');
    assert.equal(headingToDirection(358), 'N');
    assert.equal(
      pointToPalace({ x: 1.8, z: 1.8 }, { minX: -2, maxX: 2, minZ: -2, maxZ: 2 }, 0),
      'SE'
    );
  });

  it('allows free partial typing for birth year and clamps only on commit', () => {
    assert.equal(sanitizeYearDraft('199'), '199');
    assert.equal(sanitizeYearDraft(''), '');
    assert.equal(sanitizeYearDraft('19a98b7'), '1998');
    assert.equal(parseCompleteBirthYear(''), null);
    assert.equal(parseCompleteBirthYear('199'), null);
    assert.equal(parseCompleteBirthYear('1998'), 1998);
    assert.equal(parseCompleteBirthYear('1800'), null);
    assert.equal(commitBirthYearDraft('', 1994), 1994);
    assert.equal(commitBirthYearDraft('1998', 1994), 1998);
    assert.equal(commitBirthYearDraft('1850', 1994), 1920);
    assert.equal(commitBirthYearDraft('2099', 1994), 2030);
  });

  it('projects AR scan bearing points and expands office room bounds', () => {
    const northPt = projectBearingPoint({ x: 0, z: 0 }, 0, 2.5);
    assert.deepEqual(northPt, { x: 0, z: -2.5 });
    const eastPt = projectBearingPoint({ x: 0, z: 0 }, 90, 3);
    assert.deepEqual(eastPt, { x: 3, z: 0 });

    const expanded = expandBoundsForPoint(
      { minX: -1, maxX: 1, minZ: -1, maxZ: 1 },
      eastPt,
      0.35
    );
    assert.equal(expanded.maxX, 3.35);
    assert.equal(expanded.minX, -1);
  });
});

describe('Stabilized tilt-compensated compass', () => {
  const tiltCases: Array<[string, { alpha: number; beta: number; gamma: number }, number]> = [
    ['upright facing North', { alpha: 0, beta: 90, gamma: 0 }, 0],
    ['tilted past 90 deg facing North (no 180 flip)', { alpha: 0, beta: 105, gamma: 0 }, 0],
    ['upright facing East', { alpha: 270, beta: 90, gamma: 0 }, 90],
    ['upright facing South', { alpha: 180, beta: 90, gamma: 0 }, 180],
    ['flat on table facing East', { alpha: 270, beta: 4, gamma: 0 }, 90]
  ];

  for (const [name, sample, expected] of tiltCases) {
    it(`extracts stable heading: ${name}`, () => {
      const actual = extractTiltCompensatedHeading(sample as DeviceOrientationEvent);
      assert.notEqual(actual, null);
      assert.equal(Math.round(actual!), expected);
    });
  }

  it('computes shortest signed arc across 359 <-> 0 boundary', () => {
    assert.equal(shortestAngleDelta(355, 5), 10);
    assert.equal(shortestAngleDelta(5, 355), -10);
  });

  it('locks exclusively to deviceorientationabsolute when supported', () => {
    const listeners = new Map<string, Set<EventListener>>();
    const mockWindow = {
      ondeviceorientationabsolute: null,
      screen: { orientation: { angle: 0 } },
      addEventListener(type: string, fn: EventListener) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener(type: string, fn: EventListener) {
        listeners.get(type)?.delete(fn);
      }
    };
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = mockWindow;

    try {
      const emitted: number[] = [];
      const unsub = subscribeStableCompass({
        smoothing: 0.2,
        deadbandDeg: 0.1,
        onHeading: (deg) => emitted.push(deg)
      });

      // Only absolute listener should be registered — relative listener must not attach
      assert.equal(listeners.get('deviceorientationabsolute')?.size, 1);
      assert.equal(listeners.get('deviceorientation')?.size ?? 0, 0);

      const absHandler = Array.from(listeners.get('deviceorientationabsolute')!)[0];
      absHandler({ alpha: 270, beta: 90, gamma: 0, absolute: true } as unknown as Event);
      assert.equal(emitted[0], 90);

      unsub();
      assert.equal(listeners.get('deviceorientationabsolute')?.size, 0);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
