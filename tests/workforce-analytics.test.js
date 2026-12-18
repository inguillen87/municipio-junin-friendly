import test from 'node:test';
import assert from 'node:assert/strict';
import { assertWorkforceAnalytics } from '../lib/workforce-analytics.js';

const ok = () => ({ version: 'workforce-analytics.v1', generatedAt: '2026-11-30T10:00:00Z', today: '2026-11-30', active: 881,
  byAgreement: [{ label: '6', value: 299 }, { label: 'Otros', value: null }], bySector: [{ label: 'Obrero', value: 218 }], byOrganization: [], bySex: [{ label: 'Hombres', value: 503 }],
  byAge: [{ label: 'Menos de 30', value: 0 }, { label: '60 o más', value: null }], bySeniority: [], movements: [{ period: '2026-11', hires: 1, exits: 0 }],
  daily: [{ day: '2026-11-27', marks: 600, people: 302, sites: 5 }], entryHours: [{ hour: 7, people: 2930 }], weekHour: [{ weekday: 1, hour: 7, marks: 900 }], clockCoverage: [{ label: '6', value: 182 }] });

test('los totales del plantel nunca traen un grupo de menos de 10 personas ni datos de una persona', () => {
  assert.equal(assertWorkforceAnalytics(ok()).active, 881);
  for (const bad of [
    { ...ok(), bySector: [{ label: 'Intendencia', value: 3 }] },
    { ...ok(), bySex: [{ label: 'Hombres', value: 503, legajo: '12' }] },
    { ...ok(), people: [{ name: 'x' }] },
    { ...ok(), version: 'otra' },
    { ...ok(), weekHour: [{ weekday: 8, hour: 7, marks: 1 }] },
  ]) assert.throws(() => assertWorkforceAnalytics(bad), /forma esperada/);
});

test('la tarjeta de relojes toma el último día hábil y lo compara con las semanas anteriores', async () => {
  globalThis.__waNoAutoMount = true;
  const { lastWorkday, yearMovements } = await import('../assets/workforce-analytics-page.js');
  const daily = [['2026-11-20', 280], ['2026-11-23', 290], ['2026-11-27', 302], ['2026-11-28', 20], ['2026-11-29', 18]].map(([day, people]) => ({ day, people, marks: 0, sites: 1 }));
  const lw = lastWorkday(daily); assert.equal(lw.day, '2026-11-27'); assert.equal(lw.average, 285);
  assert.deepEqual(yearMovements([{ hires: 3, exits: 1 }, { hires: 2, exits: 5 }]), { hires: 5, exits: 6, balance: -1 });
});
