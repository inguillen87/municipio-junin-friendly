// Cuentas tomadas de los archivos de acreditación que la oficina YA mandó al banco (GT_PAGOS de Banco Nación, planilla
// de pagos de Santander, control de Credicoop de 66 posiciones, Transferencias varias). Sirve para los legajos que en
// GRH no tienen CBU cargado pero que la oficina igual paga todos los meses: el dato bueno está en el archivo que se
// presentó. Se lee EN ESTA COMPUTADORA; no sale nada. Cada cuenta se identifica por CUIL y sólo entra un CBU que pasa
// los dígitos de control del BCRA. Nada se guarda hasta que una persona revisa el conjunto y otra lo aprueba.
import { bankAccountCbu } from './own-bank-accounts-model.js';
import { credicoop66Read, transfersVar167Read, win1252Text } from './own-bank-output-layouts.js';
import { grhCredicoopCbuFromNumber } from './grh-bank-accounts-import.js';

const need = (ok, message) => { if (!ok) throw Error(message); };

// ── ZIP mínimo (para leer la planilla .xlsx de Santander) ──
async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export async function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  need(end >= 0, 'El archivo Excel está dañado.');
  const count = view.getUint16(end + 10, true);let p = view.getUint32(end + 16, true);const out = new Map(), dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    need(view.getUint32(p, true) === 0x02014b50, 'El archivo Excel está dañado.');
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true), nameLen = view.getUint16(p + 28, true), extra = view.getUint16(p + 30, true), comment = view.getUint16(p + 32, true), local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    out.set(name, async () => {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), data = bytes.subarray(start, start + size);
      return method === 0 ? data : await inflateRaw(data);
    });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}
const xmlText = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** Filas de la hoja «Pagos» de la planilla Santander: CUIL (columna E) y CBU (columna H) de cada pago «T». */
export async function readSantanderWorkbook(bytes) {
  const zip = await zipEntries(bytes), dec = new TextDecoder(), get = async name => { const f = zip.get(name); return f ? dec.decode(await f()) : null; };
  const book = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels');
  need(book && rels, 'No es una planilla de Excel.');
  const sheet = /<sheet\b[^>]*name="Pagos"[^>]*r:id="([^"]+)"/.exec(book) ?? /<sheet\b[^>]*r:id="([^"]+)"[^>]*name="Pagos"/.exec(book);
  need(sheet, 'La planilla no tiene la hoja «Pagos» de Santander.');
  const target = new RegExp('<Relationship\\b[^>]*Id="' + sheet[1] + '"[^>]*Target="([^"]+)"').exec(rels) ?? new RegExp('<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="' + sheet[1] + '"').exec(rels);
  need(target, 'La planilla Santander está dañada.');
  const xml = await get('xl/' + target[1].replace(/^\/?xl\//, '').replace(/^\//, ''));
  need(xml, 'La planilla Santander está dañada.');
  const sharedXml = await get('xl/sharedStrings.xml'), shared = sharedXml ? [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => xmlText([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join(''))) : [];
  const rows = [];
  for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const c of row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const ref = /r="([A-Z]+)\d+"/.exec(c[1])?.[1], type = /t="([^"]+)"/.exec(c[1])?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(c[2])?.[1], inline = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2])?.[1];
      if (!ref) continue;
      cells[ref] = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? xmlText(inline ?? '') : xmlText(v ?? '');
    }
    if (String(cells.A ?? '').trim() !== 'T') continue;
    const cuil = String(cells.E ?? '').replace(/\D/g, ''), cbu = String(cells.H ?? '').replace(/\D/g, '');
    if (/^\d{11}$/.test(cuil)) rows.push({ cuil, cbu, name: String(cells.C ?? '').trim() });
  }
  return rows;
}

/**
 * Lee un archivo de acreditación de la oficina y devuelve [{cuil, cbu, accountType, accountNumber, bank, source}].
 * Reconoce: planilla Santander (.xlsx), GT_PAGOS (200), control Credicoop (66) y Transferencias varias (167).
 */
export async function readOfficeAcreditation(name, bytes) {
  const lower = String(name ?? '').toLowerCase(), label = String(name ?? 'archivo');
  if (lower.endsWith('.xlsx') || bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return (await readSantanderWorkbook(bytes)).filter(r => bankAccountCbu(r.cbu) && r.cbu.startsWith('072')).map(r => ({ cuil: r.cuil, cbu: r.cbu, accountType: null, accountNumber: null, bank: 'BANCO SANTANDER RIO', source: label }));
  }
  const text = win1252Text(bytes), lines = text.split(/\r?\n/).filter(Boolean), width = lines[0]?.length;
  if (width === 200 && lines[0][0] === '1') {
    return lines.filter(l => l[0] === '2').map(l => ({ cuil: l.slice(49, 60), cbu: l.slice(2, 24) })).filter(r => /^\d{11}$/.test(r.cuil) && bankAccountCbu(r.cbu) && r.cbu.startsWith('011'))
      .map(r => ({ ...r, accountType: 'CA', accountNumber: null, bank: 'BCO NACION', source: label }));
  }
  if (width === 66) {
    return credicoop66Read(bytes).map(r => {
      const type = r.typeCode === '1' ? 'CC' : 'CA', cbu = r.branch === '319' ? grhCredicoopCbuFromNumber(r.number + r.verifier, r.typeCode) : null;
      return cbu ? { cuil: r.cuil, cbu, accountType: type, accountNumber: r.branch + '-' + r.number + '-' + r.verifier, bank: 'BANCO CREDICOOP SUC.JUNIN', source: label } : null;
    }).filter(Boolean);
  }
  if (width === 167) {
    return transfersVar167Read(bytes).filter(r => bankAccountCbu(r.cbu) && /^\d{11}$/.test(r.cuil ?? '')).map(r => ({ cuil: r.cuil, cbu: r.cbu, accountType: 'CA', accountNumber: null, bank: null, source: label, channel: 'credicoop_transfers' }));
  }
  throw Error('«' + label + '» no es un archivo de acreditación conocido (planilla Santander, GT_PAGOS, control Credicoop o Transferencias varias).');
}

/** Junta varios archivos: por CUIL, la cuenta (si dos archivos dan CBU distintos, el CUIL queda en conflicto y no se usa). */
export function officeAccountIndex(lists) {
  const index = new Map(), conflict = new Set();
  for (const r of lists.flat()) {
    const prev = index.get(r.cuil);
    if (prev && prev.cbu !== r.cbu) conflict.add(r.cuil); else if (!prev) index.set(r.cuil, r);
  }
  for (const c of conflict) index.delete(c);
  return { index, conflicts: conflict.size };
}
