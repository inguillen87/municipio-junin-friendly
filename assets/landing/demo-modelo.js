// Cálculo de la demo pública. Personas, importes y porcentajes inventados; todo en centavos enteros.
export const REGLAS = Object.freeze({ antiguedadPorAnio: 2, jornadaMensual: 160, jubilacion: 11, obraSocial: 3, aviso: 8 });
export const EQUIPO = Object.freeze([
  { id: 'vos', nombre: 'Vos', basico: 98000000, anios: 4, extras: 0, extrasAntes: 0 },
  { id: 'ana', nombre: 'Ana G.', basico: 104000000, anios: 11, extras: 2, extrasAntes: 2 },
  { id: 'luis', nombre: 'Luis P.', basico: 91000000, anios: 6, extras: 0, extrasAntes: 1 },
  { id: 'marta', nombre: 'Marta R.', basico: 112000000, anios: 18, extras: 0, extrasAntes: 0 },
  { id: 'carla', nombre: 'Carla V.', basico: 93000000, anios: 3, extras: 22, extrasAntes: 2 },
]);
const parte = (total, porcentaje) => Math.round(total * porcentaje / 100);
/** Recibo de una persona: haberes, descuentos y neto. */
export function recibo(p, horasExtra = p.extras) {
  const antiguedad = parte(p.basico, REGLAS.antiguedadPorAnio * p.anios), extras = Math.round(p.basico * horasExtra * 3 / (REGLAS.jornadaMensual * 2));
  const bruto = p.basico + antiguedad + extras, jubilacion = parte(bruto, REGLAS.jubilacion), obraSocial = parte(bruto, REGLAS.obraSocial);
  return { basico: p.basico, antiguedad, extras, horasExtra, bruto, jubilacion, obraSocial, neto: bruto - jubilacion - obraSocial };
}
/** Liquida a todo el equipo. `horasVos` sale de lo que la persona decidió en la jornada incompleta. */
export function liquidar(horasVos = 0) {
  const filas = EQUIPO.map(p => {
    const actual = recibo(p, p.id === 'vos' ? horasVos : p.extras), antes = recibo(p, p.extrasAntes), variacion = (actual.neto - antes.neto) * 100 / antes.neto;
    return { ...p, actual, antes, variacion, avisar: Math.abs(variacion) >= REGLAS.aviso };
  });
  return { filas, neto: filas.reduce((s, f) => s + f.actual.neto, 0), bruto: filas.reduce((s, f) => s + f.actual.bruto, 0) };
}
export const pesos = centavos => { const [e, d] = (Math.abs(centavos) / 100).toFixed(2).split('.'); return (centavos < 0 ? '-' : '') + '$ ' + e.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + d; };
/** Archivo de ejemplo. No es el formato de ningún banco. */
export function archivoEjemplo(filas) { return ['EJEMPLO SIN VALIDEZ;Persona;Importe', ...filas.map((f, i) => `${String(i + 1).padStart(4, '0')};${f.nombre};${(f.actual.neto / 100).toFixed(2).replace('.', ',')}`), `TOTAL;${filas.length};${(filas.reduce((s, f) => s + f.actual.neto, 0) / 100).toFixed(2).replace('.', ',')}`].join('\r\n') + '\r\n'; }
