// Totales inventados para el Tablero del Intendente: ninguna persona ni importe real.
export function payrollFixture() {
  const rows = [];
  const months = ['2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  months.forEach((period, i) => {
    const partial = period === '2026-11';
    rows.push({period, kind: 'M', agreement: '1', people: partial ? 50 : 500, gross: String(100000000 + i * 1000000) + '.00', deduction: '20000000.00', net: String(80000000 + i * 800000) + '.00', employer: '18000000.00', origin: i < 6 ? 'GRH' : 'MuniControl'});
    if (!partial) rows.push({period, kind: 'M', agreement: '4', people: 200, gross: '30000000.00', deduction: '6000000.00', net: '24000000.00', employer: '5000000.00', origin: i < 6 ? 'GRH' : 'MuniControl'});
  });
  rows.push({period: '2026-06', kind: 'S', agreement: '1', people: 500, gross: '50000000.00', deduction: '1.00', net: '40000000.00', employer: '9000000.00', origin: 'MuniControl'});
  return {payroll: rows, attendance: [], clocks: [{site: 'Edificio A', lastMark: new Date(Date.now() - 3600000).toISOString()}, {site: 'Galpón B', lastMark: new Date(Date.now() - 4 * 86400000).toISOString()}, {site: 'Delegación C', lastMark: null}]};
}
