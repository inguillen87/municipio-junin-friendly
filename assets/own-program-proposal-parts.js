// Propuesta de programa por partes (308). Un programa con todos los convenios supera los 4 MiB que admite un único POST
// (y Vercel corta el cuerpo a ~4,5 MB): el texto JSON del comando se manda en partes de hasta 1 Mi caracteres y después
// un pedido corto («command_parts») le pide al servidor que lo arme, lo valide igual que un envío directo y lo registre
// con el mismo own_program_command_v1 (misma idempotencia y misma aprobación por otra persona).
// Un programa que entra en un solo envío sigue yendo por el camino de siempre.
export const OWN_PROGRAM_PART_CHARS = 1048576;
export const OWN_PROGRAM_PARTS_MAX = 16;
export const OWN_PROGRAM_PARTS_MAX_BYTES = 32 * 1024 * 1024;
// Por debajo de 4 MiB (API) y de ~4,5 MB (Vercel), con margen para el sobre JSON.
export const OWN_PROGRAM_SINGLE_POST_BYTES = 3500000;
const uuid4 = v => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const sha = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const exact = (o, keys) => o !== null && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join('|') === [...keys].sort().join('|');
const partsError = (message) => Object.assign(new Error(message), {code: 'OWN_PROGRAM_INPUT_INVALID', status: 422});

export function ownProgramPartInput(raw) {
  if (!exact(raw, ['uploadId', 'index', 'count', 'totalSha256', 'content']) || !uuid4(raw.uploadId) || !Number.isInteger(raw.count) || raw.count < 2 || raw.count > OWN_PROGRAM_PARTS_MAX
    || !Number.isInteger(raw.index) || raw.index < 0 || raw.index >= raw.count || !sha(raw.totalSha256) || typeof raw.content !== 'string' || raw.content.length < 1 || raw.content.length > OWN_PROGRAM_PART_CHARS)
    throw partsError('La parte del envío no es válida.');
  return {...raw};
}
export function ownProgramPartsCommandInput(raw) {
  if (!exact(raw, ['uploadId', 'count', 'totalSha256']) || !uuid4(raw.uploadId) || !Number.isInteger(raw.count) || raw.count < 2 || raw.count > OWN_PROGRAM_PARTS_MAX || !sha(raw.totalSha256))
    throw partsError('La referencia del envío por partes no es válida.');
  return {...raw};
}
/** Corta un texto en partes de hasta `size` caracteres sin partir un par sustituto UTF-16. */
export function splitProgramText(text, size = OWN_PROGRAM_PART_CHARS) {
  const parts = [];
  for (let i = 0; i < text.length;) {
    let end = Math.min(text.length, i + size);
    if (end < text.length && /[\ud800-\udbff]/.test(text[end - 1])) end--;
    parts.push(text.slice(i, end)); i = end;
  }
  return parts;
}
export async function sha256Hex(text) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
/** Recibo corto de una propuesta registrada por partes (el programa no vuelve: ya está en la base). */
export function ownProgramPartsReceipt(r, key) {
  if (!exact(r, ['version', 'eventId', 'proposalId', 'requestKey', 'requestSha256', 'status', 'revision', 'programVersion', 'replayed', 'payrollCalculated', 'payrollPosted', 'parts'])
    || r.version !== 'own-payroll-program-parts.v1' || r.requestKey !== key || r.status !== 'pending' || r.payrollCalculated !== false || r.payrollPosted !== false
    || !sha(r.requestSha256) || !exact(r.parts, ['uploadId', 'count', 'bytes']))
    throw Object.assign(new Error('No se pudo verificar el comprobante de la propuesta.'), {code: 'OWN_PROGRAM_CONTRACT_INVALID'});
  return r;
}

/**
 * Registra un comando de programa. Si el envío entra en un POST, va como siempre; si no, por partes.
 * `send(body, key)` hace el POST a /api/internal-own-payroll-program y devuelve `data` (reintenta BUSY).
 */
export async function postOwnProgramCommand(payload, {send, key = crypto.randomUUID(), single = OWN_PROGRAM_SINGLE_POST_BYTES, partChars = OWN_PROGRAM_PART_CHARS, onProgress = () => {}} = {}) {
  const text = JSON.stringify(payload);
  const whole = JSON.stringify({operation: 'command', payload});
  if (new TextEncoder().encode(whole).byteLength <= single) return send({operation: 'command', payload}, key, whole);
  if (payload?.command !== 'propose') throw partsError('Sólo una propuesta puede enviarse por partes.');
  if (new TextEncoder().encode(text).byteLength > OWN_PROGRAM_PARTS_MAX_BYTES) throw partsError('El programa completo supera los 32 MiB. No se recortaron reglas.');
  const parts = splitProgramText(text, partChars);
  if (parts.length < 2 || parts.length > OWN_PROGRAM_PARTS_MAX) throw partsError('El programa no se pudo dividir en partes admitidas. No se recortaron reglas.');
  const uploadId = crypto.randomUUID(), totalSha256 = await sha256Hex(text);
  for (let index = 0; index < parts.length; index++) {
    onProgress({index, count: parts.length});
    await send({operation: 'part', payload: {uploadId, index, count: parts.length, totalSha256, content: parts[index]}}, crypto.randomUUID());
  }
  onProgress({index: parts.length, count: parts.length});
  return ownProgramPartsReceipt(await send({operation: 'command_parts', payload: {uploadId, count: parts.length, totalSha256}}, key), key);
}

/** POST con los mismos reintentos que usaban los paneles (BUSY: esperar y repetir el mismo intento). */
export function ownProgramSender(url = '/api/internal-own-payroll-program', {fetchImpl = (...a) => fetch(...a), wait = ms => new Promise(z => setTimeout(z, ms))} = {}) {
  return async (body, key, text = JSON.stringify(body)) => {
    for (let a = 0; a < 5; a++) {
      const r = await fetchImpl(url, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': key}, body: text});
      const j = await r.json().catch(() => null);
      if (/BUSY/.test(j?.code || '')) { await wait(2000); continue; }
      if (!r.ok || !j?.ok) throw Object.assign(new Error(j?.error || (r.status === 413 ? 'El envío supera el tamaño que admite el servidor. No se recortaron reglas.' : 'No se pudo registrar la propuesta.')), {code: j?.code, status: r.status});
      return j.data;
    }
    throw new Error('Hay otra operación en curso. Probá de nuevo en un momento.');
  };
}
