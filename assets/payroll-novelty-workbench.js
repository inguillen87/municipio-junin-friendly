import './app-routes.js';
import { createEmployeePicker } from './employee-picker.js';
import { batchDecisionHint } from './payroll-novelty-batch-hint.js';
import { noveltySelectionIssue } from './employee-picker-model.js';
import { mountAttendancePreparte } from './attendance-preparte-panel.js';
import { mountNoveltySheet } from './payroll-novelty-sheet.js';
import { reviewSheetRows } from './payroll-novelty-sheet-model.js';
import { analyzeLegajoList, appendLegajoList, filterAgileRows } from './payroll-novelty-legajo-list.js';
import { reviewNoveltyInput, decodeNoveltyInput } from './payroll-novelty-txt.js';
import { mountNoveltyTxtOptions } from './payroll-novelty-txt-panel.js';
import { NoveltyReviewError } from './payroll-novelty-review.js';
import { mountNoveltyReviewPanel, mountNoveltyIssues } from './payroll-novelty-review-panel.js';
import { amountEntryPolicy } from './payroll-novelty-amount-policy.js';
import { downloadPayrollNoveltyCsv } from './payroll-novelty-exporter.js';
import { downloadPayrollNoveltyXlsx } from './payroll-novelty-xlsx-exporter.js';
import { mountFixedNovelties } from './payroll-fixed-novelties.js';
import { MONTHLY_BATCH_MAX_ROWS, verifyMonthlyBootstrap, verifyMonthlyBatch, verifyMonthlyEmployee, buildNativeMonthlyDraft, monthlyWriteAttempt, requestedNoveltyBatch, savedNoveltyBatch, sameNoveltyDecision, nativeMonthlyPreparation, sameNativeMonthlySubject, assertNativeMonthlyPrepareReceipt } from './payroll-native-monthly-model.js';
import {mountNativeMonthlyReview} from './payroll-native-monthly-review.js';
import {mountMonthlyDecisions} from './payroll-monthly-decisions.js';
import {mountMonthlyAnnul} from './payroll-monthly-annul.js';
import {mountMonthlyCorrection} from './payroll-monthly-correction.js';
import {mountOwnPayrollNovelties} from './own-payroll-novelties-panel.js';
import {mountQuickApprovals} from './approvals-quick.js';
import {mountSacPrepare} from './sac-prepare-panel.js';
import {mountApproverBanner} from './novelty-approver-banner.js';
import {attachConceptHelp,attachCostCenterHelp} from './code-name-help.js';
import {PAGE_PRIVACY_EVENT,pageWithdrawn} from './page-privacy.js';

const API_URL = '/api/internal-payroll-novelties';
const LOGIN_URL = globalThis.MuniControlRoutes.loginHref('novedades-nomina.html');
const MAX_ROWS = MONTHLY_BATCH_MAX_ROWS;
const PAYROLL_NOVELTY_HANDOFF_KEY = 'municontrol.payroll-novelty-handoff.v1';
const PAYROLL_NOVELTY_HANDOFF_MAX_AGE_MS = 5 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTRACT_UUID = /^(?!00000000-0000-0000-0000-000000000000$)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KNOWN_COMMANDS = new Set(['submit', 'approve', 'reject', 'cancel']);
const STATE_LABELS = Object.freeze({
  draft: 'Borrador validado',
  submitted: 'Pendiente de aprobación',
  approved: 'Aprobado para exportar',
  rejected: 'Rechazado',
  cancelled: 'Cancelado',
});
const TYPE_LABELS = Object.freeze({
  monthly: 'Mensual',
  first_fortnight: 'Primera quincena',
  sac: 'SAC',
  vacation: 'Vacaciones',
  supplementary: 'Complementaria',
  final: 'Liquidación final',
  other: 'Otra',
});
const ISSUE_LABELS = Object.freeze({
  duplicate_business_key: 'Duplicada en el lote',
  concept_not_observed: 'Concepto que todavía no aparece en los datos del sistema anterior (GRH)',
  cost_center_not_observed: 'Centro de costo aún no observado',
  movement_type_not_observed: 'Tipo de movimiento aún no observado',
  already_observed: 'Novedad ya observada en el período',
  existing_movement_conflict: 'Conflicto con un movimiento existente',
  legacy_payroll_type_unclassified: 'Tipo GRH pendiente de homologación',
});

function issueLabel(issue) {
  const code = String(issue?.code || '');
  if (code !== 'legacy_payroll_type_unclassified') {
    return ISSUE_LABELS[code] || code || 'Validación';
  }
  const details = issue?.details && typeof issue.details === 'object'
    ? issue.details : {};
  if (details.basis === 'published_grh_same_period'
      && details.reason === 'versioned_payroll_type_mapping_required') {
    return 'Existe un movimiento GRH coincidente cuyo tipo aún no está homologado. Pedí clasificar ese código antes de enviar la novedad.';
  }
  return 'El tipo GRH necesita revisión y homologación antes de enviar la novedad.';
}

const byId = (id) => document.getElementById(id);
let reviewPanel = null;
let savedReviewPanel = null;
let monthlyDecisions = null;
let monthlyAnnul = null;
let monthlyCorrection = null;
let ownBulkLocked = false, ownBulkNovelties = null, fixedLocked = false;
const decisionMonthlyLocked = () => monthlyDecisions?.locked() || monthlyAnnul?.locked() || monthlyCorrection?.locked();
const otherMonthlyLocked = () => fixedLocked || decisionMonthlyLocked();
const monthlyLocked = () => ownBulkLocked || otherMonthlyLocked();
let reviewedBatch = null;
let detailReadVersion = 0;
let txtOptions = null;
let sheetEditor = null;
let attendancePreparte = null;
let fixedNovelties = null;
let employeePicker = null;
let issuesPanel = null;
let pendingFileReader = null;
let fileReadVersion = 0;
let bootstrapState = null;
let preparedDraft = null;
let preparedDraftKey = null;
let preparedEntryMode = null;
let selectedBatchId = null;
let redirectIssued = false;
let agileDraftRows = [];
let agileTemplate = null;
const busyEntryFields = new Map();
let handoffRequiresPayrollTypeSelection = false;
const pendingTransitionAttempts = new Map();
let monthlySubject = null;
let monthlyContractId = null;
let monthlyPicker = null;
let directoryAllowed = false;
let requestEpoch = 0;
let lookupEpoch = 0;
let readBlocked = false;
let pendingWrite = null;
let preparedNativeReview = null;
let invalidEntryField = null;
const nativeMonthlyReview = mountNativeMonthlyReview(byId('nativeMonthlyReview'),()=>applyMonthlyLocks());
let suspendedFields = null;
const pendingDisabled = new Map();
const requestedMonthlyContract = new URL(location.href).searchParams.get('monthlyContractId');
const hasRequestedBatch = new URL(location.href).searchParams.has('batchId');

function nativeSelected() { return monthlySubject?.origin === 'MUNICONTROL'; }
function canUseMonthlySubject() { return hasCapability('payroll.novelty.prepare') && hasCapability('payroll.novelty.nominal.read'); }
function renderMonthlySubject() {
  byId('legajo').maxLength = nativeSelected() ? 128 : 20;
  const host = byId('nativeMonthlySubject');
  host.textContent = readBlocked || !hasCapability('payroll.novelty.nominal.read') ? '' : monthlySubject
    ? `${monthlySubject.origin === 'MUNICONTROL' ? 'Registro propio de MuniControl' : 'Fuente GRH'} · ${monthlySubject.employeeName || 'Nombre no informado'} · Legajo ${monthlySubject.legajo}`
    : monthlyContractId ? 'El vínculo elegido necesita una consulta vigente. Actualizalo para continuar.' : 'Elegí una persona para verificar su vínculo. Los registros propios admiten una novedad mensual por vez.';
  byId('nativeMonthlyPick').hidden = !directoryAllowed;
  byId('nativeMonthlyRefresh').hidden = !monthlyContractId;
  byId('nativeMonthlyClear').hidden = !monthlyContractId;
  byId('nativeMonthlyPanel').hidden = !hasCapability('payroll.novelty.nominal.read');
}
function applyMonthlyLocks() {
  const busy = document.body.dataset.busy === 'true';
  if (!pendingWrite && !monthlyLocked() && pendingDisabled.size) {
    for (const [field, disabled] of pendingDisabled) {
      field.disabled = disabled;
      // A retry began while the pending lock was active. Its busy snapshot must
      // restore the pre-attempt state, not that temporary lock, after the ACK.
      if (busyEntryFields.has(field)) busyEntryFields.set(field,disabled);
    }
    pendingDisabled.clear();
  }
  const selected = Boolean(monthlyContractId);
  if (selected) {
    byId('legajo').disabled = true;
    byId('pickLegajoButton').disabled = true;
    document.querySelectorAll('[name="sourceMode"]').forEach(radio => { radio.disabled = true; });
    if (nativeSelected() || !monthlySubject) byId('payrollType').disabled = true;
  }
  byId('nativeMonthlyPick').disabled = busy || Boolean(pendingWrite) || !canUseMonthlySubject() || !directoryAllowed;
  byId('nativeMonthlyRefresh').disabled = busy || Boolean(pendingWrite) || !canUseMonthlySubject();
  byId('nativeMonthlyClear').disabled = busy || Boolean(pendingWrite);
  if (selected && !monthlySubject || readBlocked) {
    byId('preflightButton').disabled = true;
    byId('prepareButton').disabled = true;
  }
  if (nativeSelected() && !pendingWrite) byId('prepareButton').disabled = busy || readBlocked || !canUseMonthlySubject() || !preparedNativeReview || !nativeMonthlyReview.confirmed(preparedNativeReview);
  if ((pendingWrite || monthlyLocked()) && !busy) {
    for (const field of document.querySelectorAll('#entrySection input, #entrySection select, #entrySection textarea, #entrySection button, #detailActions button, #batchRows input, #batchRows button')) {
      if (!pendingDisabled.has(field)) pendingDisabled.set(field, field.disabled);
      field.disabled = true;
    }
  }
  byId('nativeMonthlyPending').hidden = !pendingWrite;
  byId('nativeMonthlyRetry').disabled = busy || readBlocked || !pendingWrite
    || monthlyLocked()
    || pendingWrite.attempt.scopeKey !== principalKey(bootstrapState?.principal)
    || !hasCapability(pendingWrite.attempt.command === 'prepare' ? 'payroll.novelty.prepare' : ['approve','reject'].includes(pendingWrite.attempt.command) ? 'payroll.novelty.approve' : 'payroll.novelty.prepare')
    || (pendingWrite.requiresNominal || pendingWrite.contractVersion === 'payroll-novelty-batch.v2') && !hasCapability('payroll.novelty.nominal.read');
  fixedNovelties?.setExternalBusy(busy || Boolean(pendingWrite) || ownBulkLocked || Boolean(decisionMonthlyLocked()));
  ownBulkNovelties?.setExternalBusy(busy || Boolean(pendingWrite) || Boolean(otherMonthlyLocked()));
  monthlyDecisions?.update();
  monthlyAnnul?.update();
  monthlyCorrection?.update();
  byId('refreshButton').disabled = busy || Boolean(monthlyDecisions?.inFlight()) || Boolean(monthlyAnnul?.inFlight()) || Boolean(monthlyCorrection?.inFlight());
  renderPreparationGuide();
  // Releasing a lock restores the snapshot taken while it was active; the clock pre-report recomputes its own controls.
  if (!busy && !pendingWrite && !monthlyLocked()) attendancePreparte?.refreshAccess?.();
}
function renderPreparationGuide() {
  const help = byId('prepareHelp');
  if (!help) return;
  const text = pendingWrite ? 'Hay un envío pendiente de confirmación. Consultá el mismo intento antes de crear otro lote.'
    : readBlocked ? 'Actualizá la consulta para comprobar el acceso antes de continuar.'
    : document.body.dataset.busy === 'true' ? 'Esperá a que termine la operación en curso.'
    : !hasCapability('payroll.novelty.prepare') ? 'Este acceso no permite crear lotes.'
    : monthlyContractId && !monthlySubject ? 'Actualizá el vínculo elegido antes de validar la novedad.'
    : invalidEntryField ? 'Corregí el campo señalado y volvé a presionar Validar y previsualizar. Todavía no se guardó el lote.'
    : !preparedDraft ? 'Paso 1: completá la carga y presioná Validar y previsualizar. Paso 2: revisá la previa para habilitar Guardar lote.'
    : nativeSelected() && !nativeMonthlyReview.confirmed(preparedNativeReview) ? 'Revisá todos los datos de la previa y marcá la confirmación para habilitar Guardar lote.'
    : 'Previa lista. Guardar lote deja estas novedades en borrador; no calcula una liquidación ni genera un recibo nuevo.';
  if (help.textContent !== text) help.textContent = text;
}
function clearEntryValidation() {
  if (invalidEntryField) {
    byId(invalidEntryField)?.removeAttribute('aria-invalid');
    byId(invalidEntryField)?.removeAttribute('aria-errormessage');
  }
  invalidEntryField = null;
}
function clearConsulted() {
  if (typeof monthlyDecisions !== 'undefined') monthlyDecisions?.clear();
  if (typeof monthlyAnnul !== 'undefined') monthlyAnnul?.clear();
  if (typeof monthlyCorrection !== 'undefined') monthlyCorrection?.clear();
  cancelFileRead();
  requestEpoch++; lookupEpoch++; readBlocked = true;
  clearBatchDetail();
  if (!suspendedFields) suspendedFields = [...byId('entrySection').querySelectorAll('input,select,textarea')].filter(field => field.type !== 'file').map(field => [field,field.value,field.checked]);
  for (const [field] of suspendedFields) { if (!['radio','checkbox'].includes(field.type)) field.value = ''; }
  reviewPanel?.clear(); issuesPanel?.clear();
  nativeMonthlyReview.clear(); preparedNativeReview=null;
  byId('previewPanel').hidden = true;
  byId('batchRows').replaceChildren(); byId('batchTable').hidden = true; byId('batchEmpty').hidden = true;
  byId('detailRows').replaceChildren(); byId('detailActions').replaceChildren(); byId('detailPanel').hidden = true;
  for (const id of ['detailTitle','detailState','detailPeriod','detailType','detailCount','detailIssues','pickedLegajoName','nativeMonthlySubject','sessionScope']) byId(id).textContent = '';
  employeePicker?.close(); monthlyPicker?.close(); attendancePreparte?.clear(); sheetEditor?.clearLookupLabels();
  byId('agileRows').replaceChildren();
  // The sheet retains its volatile draft internally; remove rendered nominal
  // cells until a fresh bootstrap authorizes rendering it again.
  byId('sheetFields').querySelectorAll('tbody').forEach(body=>body.replaceChildren());
  byId('entrySection').hidden = true; byId('readOnlySection').hidden = true;
  fixedNovelties?.deny(); applyMonthlyLocks();
}
function discardLocalDraft({preservePending=true}={}) {
  if(!preservePending)pendingWrite = null;
  monthlySubject = null; monthlyContractId = null; suspendedFields = null;
  pendingTransitionAttempts.clear();
  for (const field of byId('entrySection').querySelectorAll('input,textarea')) {
    if (field.type === 'radio') field.checked = field.value === 'individual';
    else if (field.type === 'checkbox') field.checked = false;
    else field.value = '';
  }
  txtOptions?.reset();
  attendancePreparte?.clear(); sheetEditor?.clear(); agileDraftRows = []; agileTemplate = null; clearAgileInput();
  invalidatePreparedDraft(); updateMode(); applyMonthlyLocks();
}
async function chooseMonthlySubject(contractId, expectedOrigin = null) {
  if (!CONTRACT_UUID.test(contractId || '') || !canUseMonthlySubject() || pendingWrite || document.body.dataset.busy === 'true') return;
  const generation = ++lookupEpoch;
  monthlyContractId = contractId;
  monthlySubject = null;
  invalidatePreparedDraft();
  document.querySelector('[name="sourceMode"][value="individual"]').checked = true;
  updateMode(); byId('legajo').value = ''; renderMonthlySubject();
  setBusy(true,'Verificando el vínculo de la persona…');
  try {
    const payload = await api(`${API_URL}?resource=employee&version=2&contractId=${encodeURIComponent(contractId)}`);
    const subject = verifyMonthlyEmployee(payload,contractId);
    if (generation !== lookupEpoch || readBlocked) return;
    if(expectedOrigin&&subject.origin!==expectedOrigin)throw Error('El origen del vínculo cambió desde la búsqueda. Actualizá la consulta y revisá la persona antes de preparar.');
    monthlySubject = subject;
    byId('legajo').maxLength = subject.origin === 'MUNICONTROL' ? 128 : 20;
    byId('legajo').value = subject.legajo;
    if (nativeSelected()) byId('payrollType').value = 'monthly';
    renderMonthlySubject();
    showMessage('success','Vínculo verificado','Completá el concepto y las unidades o el importe, y revisá antes de guardar.');
  } catch(error) { if (!error.stale) showMessage('error','No se pudo verificar el vínculo',errorMessage(error)); }
  finally { setBusy(false); }
}

const AGILE_TEMPLATE_FIELD_IDS = Object.freeze([
  'periodMonth', 'payrollType', 'conceptSourceId', 'costCenterSourceId',
  'adjustmentMonth', 'quantityDecimal', 'amountArs', 'manualAmountEnabled', 'movementType',
  'legalInstrument', 'observation', 'forced',
]);

function setBusy(value, label = '') {
  if (value) { employeePicker?.close(); monthlyPicker?.close(); }
  document.body.dataset.busy = value ? 'true' : 'false';
  if (value) {
    for (const field of byId('entrySection').querySelectorAll('input, select, textarea')) {
      if (!busyEntryFields.has(field)) busyEntryFields.set(field, field.disabled);
      field.disabled = true;
    }
  } else {
    for (const [field, disabled] of busyEntryFields) field.disabled = disabled;
    busyEntryFields.clear();
  }
  for (const button of document.querySelectorAll('button')) if (!button.closest('[data-fixed-shell],[data-own-novelties-shell]')) button.disabled = Boolean(value);
  if (!value) savedReviewPanel?.render();
  fixedNovelties?.setExternalBusy(value || Boolean(pendingWrite) || ownBulkLocked || Boolean(decisionMonthlyLocked()));
  ownBulkNovelties?.setExternalBusy(value || Boolean(pendingWrite) || Boolean(otherMonthlyLocked()));
  if (!value) {
    byId('prepareButton').disabled = preparedDraft === null;
    if (!readBlocked) { renderAgileRows(); reviewPanel?.render(); }
  }
  sheetEditor?.setDisabled(value || readBlocked);
  attendancePreparte?.setDisabled(value || readBlocked || Boolean(monthlyContractId) || Boolean(pendingWrite));
  if (value && document.querySelector('[name="sourceMode"]:checked')?.value === 'sheet') {
    byId('periodMonth').disabled = true;
    byId('payrollType').disabled = true;
    document.querySelectorAll('[name="sourceMode"]').forEach(radio => { radio.disabled = true; });
  }
  byId('busyStatus').hidden = !value;
  byId('busyStatus').textContent = label || 'Procesando solicitud…';
  applyMonthlyLocks();
}

function showMessage(kind, title, detail = '') {
  const host = byId('messageHost');
  host.hidden = false;
  host.dataset.kind = kind;
  host.replaceChildren();
  const strong = document.createElement('strong');
  strong.textContent = title;
  host.appendChild(strong);
  if (detail) {
    const paragraph = document.createElement('p');
    paragraph.textContent = detail;
    host.appendChild(paragraph);
  }
}

function clearMessage() {
  byId('messageHost').hidden = true;
  byId('messageHost').replaceChildren();
}

function invalidatePreparedDraft(event) {
  if (pendingWrite) return;
  if (event?.target?.closest?.('[data-review-only]')) return;
  if (invalidEntryField && (event?.target?.id === invalidEntryField || event?.target?.name === 'sourceMode')) { clearEntryValidation(); clearMessage(); }
  if (event?.target?.id !== 'bulkFile') cancelFileRead();
  reviewPanel?.clear();
  issuesPanel?.clear();
  preparedDraft = null;
  preparedNativeReview = null; nativeMonthlyReview.clear();
  preparedDraftKey = null;
  preparedEntryMode = null;
  byId('previewPanel').hidden = true;
  byId('prepareButton').disabled = true;
  applyMonthlyLocks();
}

function errorMessage(error) {
  if (error?.payload?.error) {
    const ordinal = Number(error.payload?.details?.rowOrdinal);
    return Number.isSafeInteger(ordinal)
      ? `${error.payload.error} Revisá la fila ${ordinal}.`
      : error.payload.error;
  }
  return error instanceof Error ? error.message : 'La operación no pudo completarse.';
}

async function api(url, options = {}) {
  const epoch = requestEpoch;
  const response = await fetch(url, {
    credentials: 'same-origin',
    signal: AbortSignal.timeout(30000),
    ...options,
    headers: { Accept: 'application/json', ...(options.headers || {}) },
  });
  if (epoch !== requestEpoch) throw Object.assign(new Error('La consulta quedó sin autorización vigente.'),{stale:true});
  if (response.status === 401) {
    clearConsulted();
    if (!redirectIssued) {
      redirectIssued = true;
      location.replace(LOGIN_URL);
    }
    throw Object.assign(new Error('La sesión venció.'),{status:401});
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (epoch !== requestEpoch) throw Object.assign(new Error('La consulta quedó sin autorización vigente.'),{stale:true});
  if (response.status === 403) clearConsulted();
  if (!response.ok || payload?.ok !== true) {
    const error = new Error(payload?.error || `La API respondió ${response.status}.`);
    error.payload = payload;
    error.status = response.status;
    throw error;
  }
  return payload;
}

function exactMonth(value, name, { nullable = false } = {}) {
  if (!value && nullable) return null;
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(value || '')) {
    throw new Error(`${name} debe tener un mes válido.`);
  }
  const month = `${value}-01`;
  if (month < '2008-01-01' || month > '2099-12-01') {
    throw new Error(`${name} debe estar entre enero de 2008 y diciembre de 2099.`);
  }
  return month;
}

function nullable(value) {
  const normalized = String(value ?? '').replace(/\r\n?/g, '\n').trim();
  return normalized || null;
}

function canonicalDecimal(value, name) {
  const normalized = nullable(value);
  if (normalized === null) return null;
  const canonical = normalized.replace(',', '.');
  if (!/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(canonical)
      || canonical === '-0' || /^-0\.0+$/.test(canonical)) {
    throw new Error(`${name} debe ser un decimal exacto, sin separadores de miles.`);
  }
  return canonical;
}

function amountToCents(value) {
  const raw = nullable(value);
  if (raw === null) return null;
  const canonical = raw.replace(',', '.');
  const match = /^(-?)(0|[1-9]\d{0,15})(?:\.([0-9]{1,2}))?$/.exec(canonical);
  if (!match) throw new Error('El importe debe tener hasta dos decimales y no usar separadores de miles.');
  const cents = (BigInt(match[2]) * 100n) + BigInt((match[3] || '').padEnd(2, '0') || '0');
  if (match[1] && cents === 0n) throw new Error('El importe no admite cero negativo.');
  return (match[1] ? -cents : cents).toString();
}

function parseBoolean(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (['si', 'sí', 'true', '1'].includes(normalized)) return true;
  if (['no', 'false', '0', ''].includes(normalized)) return false;
  throw new Error('Forzado debe indicar SI o NO.');
}

function rowFromValues(values, ordinal, periodMonth, verifiedSubject = null) {
  const [
    legajoValue, conceptValue, costCenterValue, adjustmentValue, quantityValue,
    amountValue, movementValue, legalValue, observationValue, forcedValue,
  ] = values;
  const ownLegajo = verifiedSubject?.origin === 'MUNICONTROL';
  const legajo = ownLegajo ? String(legajoValue || '') : String(legajoValue || '').trim();
  const conceptSourceId = String(conceptValue || '').trim();
  const costCenterSourceId = nullable(costCenterValue);
  if (ownLegajo ? legajo !== verifiedSubject.legajo : !/^(?:0|[1-9]\d{0,19})$/.test(legajo)) throw Object.assign(new Error(ownLegajo
    ? `Fila ${ordinal}: legajo inválido. Volvé a verificar la persona seleccionada.`
    : `Fila ${ordinal}: legajo inválido. Ingresá sólo el número, sin separadores, letras o ceros iniciales.`), { entryField: 'legajo' });
  if (!/^(?:0|[1-9]\d{0,19})$/.test(conceptSourceId)) throw new Error(`Fila ${ordinal}: concepto inválido.`);
  if (costCenterSourceId && !/^(?:0|[1-9]\d{0,19})$/.test(costCenterSourceId)) {
    throw new Error(`Fila ${ordinal}: centro de costo inválido.`);
  }
  const adjustmentMonth = exactMonth(String(adjustmentValue || '').trim(), 'Mes de ajuste', { nullable: true });
  if (adjustmentMonth && adjustmentMonth > periodMonth) {
    throw new Error(`Fila ${ordinal}: el mes de ajuste supera el período.`);
  }
  const quantityDecimal = canonicalDecimal(quantityValue, 'Unidades');
  const amountCents = amountToCents(amountValue);
  if (quantityDecimal === null && amountCents === null) {
    throw new Error(`Fila ${ordinal}: informá unidades o importe.`);
  }
  const movementType = nullable(movementValue);
  if (movementType && !/^[a-z0-9][a-z0-9._-]{0,31}$/.test(movementType.toLowerCase())) {
    throw new Error(`Fila ${ordinal}: movimiento inválido.`);
  }
  const legalInstrument = nullable(legalValue);
  const observation = nullable(observationValue);
  if ((legalInstrument?.length || 0) > 160 || (observation?.length || 0) > 500
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(legalInstrument || '')
      || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(observation || '')) {
    throw new Error(`Fila ${ordinal}: instrumento u observación demasiado extensos.`);
  }
  const forced = parseBoolean(forcedValue);
  if (forced && (amountCents === null || !observation || observation.length < 10)) {
    throw new Error(`Fila ${ordinal}: una novedad forzada exige importe y justificación.`);
  }
  return {
    rowOrdinal: ordinal,
    legajo,
    conceptSourceId,
    costCenterSourceId,
    adjustmentMonth,
    quantityDecimal,
    amountCents,
    movementType: movementType ? movementType.toLowerCase() : null,
    legalInstrument,
    observation,
    forced,
  };
}

function currentEntryValues() {
  return [
    byId('legajo').value,
    byId('conceptSourceId').value,
    byId('costCenterSourceId').value,
    byId('adjustmentMonth').value,
    byId('quantityDecimal').value,
    amountEntryPolicy({manual:byId('manualAmountEnabled').checked,forced:byId('forced').checked,value:byId('amountArs').value}).rawValue,
    byId('movementType').value,
    byId('legalInstrument').value,
    byId('observation').value,
    byId('forced').checked ? 'SI' : 'NO',
  ];
}

function individualRows(periodMonth) {
  return [rowFromValues(currentEntryValues(), 1, periodMonth, monthlySubject)];
}

function agileRows(periodMonth) {
  if (byId('agileLegajos').value.trim() || byId('legajo').value.trim()) {
    throw new Error('Hay legajos escritos que todavía no se agregaron al lote. Agregalos o limpiá esos campos antes de validar.');
  }
  if (!agileDraftRows.length) {
    throw new Error('Agregá al menos un legajo a la carga rápida antes de validar.');
  }
  const rows = agileDraftRows.map((row, index) => ({ ...row, rowOrdinal: index + 1 }));
  for (const row of rows) {
    if (row.adjustmentMonth && row.adjustmentMonth > periodMonth) {
      throw new Error(`Fila ${row.rowOrdinal}: el mes de ajuste supera el período actual.`);
    }
  }
  return rows;
}

function bulkRows(periodMonth) {
  // Exact CSV contract retained:
  // 'legajo', 'concepto', 'centro_costo', 'mes_ajuste', 'unidades', 'importe_ars'
  // 'movimiento', 'instrumento_legal', 'observacion', 'forzado'
  if (pendingFileReader) throw new Error('Esperá a que termine la lectura del archivo.');
  return reviewNoveltyInput(byId('bulkSource').value, rowFromValues, periodMonth, txtOptions.options());
}

function duplicateCheck(rows) {
  const seen = new Map();
  for (const row of rows) {
    const key = [
      row.legajo, row.conceptSourceId, row.costCenterSourceId || '',
      row.adjustmentMonth || '', row.movementType || '',
    ].join('|');
    if (seen.has(key)) {
      throw new Error(`Fila ${row.rowOrdinal}: duplica la fila ${seen.get(key)}.`);
    }
    seen.set(key, row.rowOrdinal);
  }
}

function buildDraft() {
  if (pendingWrite || readBlocked) throw Error('Consultá la confirmación pendiente antes de modificar la carga.');
  if (monthlyContractId && !monthlySubject) throw Error('Actualizá el vínculo elegido antes de preparar la novedad.');
  const entryMode = document.querySelector('[name="sourceMode"]:checked')?.value;
  const periodMonth = entryMode === 'agile' && agileTemplate
    ? agileTemplate.periodMonth
    : exactMonth(byId('periodMonth').value, 'Período');
  const payrollType = entryMode === 'agile' && agileTemplate
    ? agileTemplate.payrollType
    : byId('payrollType').value;
  if(sheetEditor?.boundPeriod() && (periodMonth.slice(0,7)!==sheetEditor.boundPeriod() || payrollType!=='monthly' || entryMode!=='sheet')) throw Error('El preparte quedó vinculado al mes '+sheetEditor.boundPeriod()+'. Vaciá la planilla para cambiar de período.');
  const allowedTypes = bootstrapState?.limits?.payrollTypes || [];
  if (!allowedTypes.includes(payrollType)) throw new Error('El tipo de liquidación no está habilitado.');
  const rows = entryMode === 'bulk'
    ? bulkRows(periodMonth)
    : entryMode === 'sheet'
      ? reviewSheetRows(sheetEditor.values(), rowFromValues, periodMonth)
      : entryMode === 'agile'
        ? agileRows(periodMonth)
        : individualRows(periodMonth);
  if (rows.length > agileMaximum()) throw new Error(`Este ámbito admite hasta ${agileMaximum()} filas por lote.`);
  duplicateCheck(rows);
  const sourceMode = ['agile', 'sheet'].includes(entryMode) ? 'bulk' : entryMode;
  const draft = { sourceMode, periodMonth, payrollType, rows };
  if (monthlySubject && (entryMode !== 'individual' || rows[0]?.legajo !== monthlySubject.legajo)) throw Error('La carga debe corresponder a la persona elegida. Quitá esa selección para cambiar el legajo o el modo.');
  if (nativeSelected()) {
    if (!canUseMonthlySubject()) throw Error('Falta autorización vigente para consultar y preparar esta novedad.');
    return buildNativeMonthlyDraft(draft,monthlySubject);
  }
  return draft;
}

function moneyFromCents(value) {
  if (value === null || value === undefined || value === '') return '—';
  const cents = BigInt(String(value));
  const sign = cents < 0n ? '-' : '';
  const unsigned = cents < 0n ? -cents : cents;
  return `${sign}$ ${(unsigned / 100n).toLocaleString('es-AR')},${String(unsigned % 100n).padStart(2, '0')}`;
}

function renderPreflight(draft) {
  reviewPanel.setRows(draft.rows,null,nativeSelected()?monthlySubject:null);
  if(nativeSelected()){
    preparedNativeReview=nativeMonthlyPreparation(draft,monthlySubject,principalKey(bootstrapState.principal));
    nativeMonthlyReview.show(preparedNativeReview);
  }
  byId('prepareButton').disabled = false;
  applyMonthlyLocks();
}

function capabilitySet(principal = bootstrapState?.principal) {
  return new Set(Array.isArray(principal?.capabilities) ? principal.capabilities : []);
}

function hasCapability(capability, principal = bootstrapState?.principal) {
  if (arguments.length < 2 && readBlocked) return false;
  return capabilitySet(principal).has(capability);
}

function capabilityText(principal) {
  const capabilities = capabilitySet(principal);
  const labels = [];
  if (capabilities.has('payroll.novelty.prepare')) labels.push('preparar lotes');
  if (capabilities.has('payroll.novelty.approve')) labels.push('aprobar o rechazar');
  if (capabilities.has('payroll.novelty.export')) labels.push('exportar aprobados');
  return labels.length ? labels.join(' · ') : 'consulta habilitada';
}

function principalKey(principal) {
  return [
    principal?.email ?? principal?.user?.email,
    principal?.membershipId ?? principal?.tenant?.membershipId,
    principal?.tenantId ?? principal?.tenant?.id,
    principal?.certifiedBindingId,
  ].map((value) => String(value || '').trim().toLowerCase()).join('|');
}

function assertBatchContract(batch, { detail = false } = {}) {
  return verifyMonthlyBatch(batch,{mode:detail ? 'detail' : 'bootstrap'});
}

function stateClass(status) {
  return ['approved', 'draft', 'submitted', 'rejected', 'cancelled'].includes(status)
    ? status : 'unknown';
}

function appendBatchHint(host, batch) {
  const hint = batchDecisionHint(batch, bootstrapState?.principal);
  if (!hint) return;
  const note = document.createElement('small');
  note.className = 'batch-hint' + (hint.yours ? ' is-yours' : '');
  note.textContent = hint.text;
  host.appendChild(note);
}

function renderBatches() {
  const batches = monthlyDecisions && !readBlocked ? monthlyDecisions.view()
    : Array.isArray(bootstrapState?.batches) ? bootstrapState.batches : [];
  const body = byId('batchRows');
  body.replaceChildren();
  byId('batchEmpty').hidden = batches.length > 0;
  byId('batchEmpty').textContent = bootstrapState?.batches?.length
    ? 'No hay lotes para este filtro. Cambiá la búsqueda o el estado; la selección completa se conserva.'
    : 'Todavía no hay lotes para mostrar con tu usuario en este municipio.';
  byId('batchTable').hidden = batches.length === 0;
  for (const batchValue of batches) {
    const batch = assertBatchContract(batchValue);
    const tr = document.createElement('tr');
    tr.dataset.batchId = batch.id;
    const values = [
      String(batch.id || '').slice(0, 8).toUpperCase(),
      String(batch.periodMonth || '').slice(0, 7),
      TYPE_LABELS[batch.payrollType] || batch.payrollType || '—',
      Number(batch.rowCount || 0),
    ];
    values.forEach((value) => {
      const td = document.createElement('td');
      td.textContent = String(value);
      tr.appendChild(td);
    });
    const status = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `status ${stateClass(batch.status)}`;
    badge.textContent = batch.reasonCode === 'annulled_after_review' ? 'Anulado tras revisión' : batch.reasonCode === 'corrected_after_review' ? 'Corregido tras revisión' : STATE_LABELS[batch.status] || batch.status || 'Sin estado';
    status.appendChild(badge);
    appendBatchHint(status, batch);
    tr.appendChild(status);
    const actionCell = document.createElement('td');
    if (hasCapability('payroll.novelty.nominal.read')) {
      const view = document.createElement('button');
      view.type = 'button';
      view.className = 'button compact';
      view.textContent = 'Abrir';
      view.addEventListener('click', () => openBatch(batch.id));
      actionCell.appendChild(view);
    } else {
      const restricted = document.createElement('span');
      restricted.className = 'muted';
      restricted.textContent = 'Detalle restringido';
      actionCell.appendChild(restricted);
    }
    tr.appendChild(actionCell);
    monthlyDecisions?.addSelector(batch,actionCell);
    body.appendChild(tr);
  }
}

function actionLabel(command) {
  return {
    submit: 'Enviar a aprobación',
    approve: 'Aprobar para exportar',
    reject: 'Rechazar',
    cancel: 'Cancelar lote',
  }[command] || command;
}

function createActionButton(batch, command) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = command === 'approve' || command === 'submit'
    ? 'button primary' : command === 'reject' || command === 'cancel'
      ? 'button danger' : 'button';
  button.textContent = actionLabel(command);
  button.addEventListener('click', () => applyTransition(batch, command));
  return button;
}

function clearBatchDetail() {
  detailReadVersion++;
  reviewedBatch = null;
  savedReviewPanel?.clear();
  byId('detailRows').replaceChildren(); byId('detailActions').replaceChildren();
  for (const id of ['detailTitle','detailState','detailPeriod','detailType','detailCount','detailIssues']) byId(id).textContent = '';
  byId('detailPanel').hidden = true;
}

function renderBatchDetail(payload) {
  const batch = savedNoveltyBatch(payload?.data);
  savedReviewPanel.setBatch(batch);
  reviewedBatch = batch;
  selectedBatchId = batch.id;
  const native = batch.contractVersion==='payroll-novelty-batch.v2';
  byId('detailExportNote').textContent = native
    ? 'Excel y CSV de control: conservan la identidad del registro propio y los valores informados. No son una liquidación ni un archivo para cargar en otro sistema.'
    : 'Excel de revisión: conserva legajos, conceptos e importes como texto exacto para abrirlos sin pérdida de precisión. El CSV es la salida técnica de integración; no lo abras y vuelvas a guardar con Excel.';
  byId('detailTitle').textContent = `Lote ${String(batch.id).slice(0, 8).toUpperCase()}`;
  byId('detailState').textContent = batch.reasonCode === 'annulled_after_review' ? 'Anulado tras revisión' : batch.reasonCode === 'corrected_after_review' ? 'Corregido tras revisión' : STATE_LABELS[batch.status] || batch.status;
  byId('detailPeriod').textContent = String(batch.periodMonth || '').slice(0, 7);
  byId('detailType').textContent = TYPE_LABELS[batch.payrollType] || batch.payrollType || '—';
  byId('detailCount').textContent = String(batch.rowCount || batch.rows?.length || 0);
  byId('detailIssues').textContent = `${Number(batch.blockingIssueCount || 0)} bloqueantes · ${Number(batch.warningIssueCount || 0)} avisos`;
  if (batch.contractVersion==='payroll-novelty-batch.v2') byId('detailIssues').textContent += batch.rows[0].identityCurrent
    ? ' · Registro propio de MuniControl · Identidad del vínculo verificada'
    : ' · Registro propio de MuniControl · El vínculo cambió: requiere una nueva preparación';
  const actions = byId('detailActions');
  actions.replaceChildren();
  const commands = Array.isArray(batch.allowedCommands) ? batch.allowedCommands : [];
  byId('rejectReasonField').hidden = !commands.includes('reject');
  appendBatchHint(actions, batch);
  for (const command of commands) actions.appendChild(createActionButton(batch, command));
  if (batch.canExport === true) {
    const excelButton = document.createElement('button');
    excelButton.type = 'button';
    excelButton.className = 'button primary';
    excelButton.textContent = native ? 'Descargar Excel de control' : 'Descargar Excel de revisión';
    excelButton.addEventListener('click', () => exportBatch(batch.id, 'xlsx'));
    actions.appendChild(excelButton);
    const csvButton = document.createElement('button');
    csvButton.type = 'button';
    csvButton.className = 'button';
    csvButton.textContent = native ? 'Descargar CSV de control' : 'Descargar CSV técnico';
    csvButton.addEventListener('click', () => exportBatch(batch.id, 'csv'));
    actions.appendChild(csvButton);
  }
  if (!actions.querySelector('button')&&!actions.querySelector('.batch-hint')) {
    const note = document.createElement('span');
    note.className = 'muted';
    note.textContent = 'No hay acciones habilitadas para esta sesión y estado.';
    actions.appendChild(note);
  }
  byId('detailPanel').hidden = false;
  byId('detailPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  applyMonthlyLocks();
}

async function loadBootstrap({ quiet = false } = {}) {
  if (!quiet) setBusy(true, 'Consultando capacidades y lotes vigentes…');
  try {
    const payload = verifyMonthlyBootstrap(await api(`${API_URL}?resource=bootstrap&version=2`));
    const previous = bootstrapState?.principal;
    const changed = Boolean(previous && principalKey(previous) !== principalKey(payload.principal));
    const authorityChanged = Boolean(previous && (previous.roleKey !== payload.principal.roleKey || JSON.stringify(previous.capabilities) !== JSON.stringify(payload.principal.capabilities)));
    const limitsChanged = Boolean(bootstrapState && JSON.stringify(bootstrapState.limits)!==JSON.stringify(payload.limits));
    if (changed) {
      requestEpoch++; lookupEpoch++;
      clearConsulted(); discardLocalDraft(); selectedBatchId = null;
    } else if (authorityChanged) {
      clearConsulted();
      monthlySubject = null;
      if (!pendingWrite) invalidatePreparedDraft();
      employeePicker?.close(); monthlyPicker?.close();
    }
    bootstrapState = payload;
    readBlocked = false;
    monthlyDecisions?.setAccess(payload);
    monthlyAnnul?.setAccess(payload);
    monthlyCorrection?.setAccess(payload);
    const mayRestore = !monthlyContractId || hasCapability('payroll.novelty.nominal.read');
    if (!changed && suspendedFields && mayRestore) {
      for (const [field,value,checked] of suspendedFields) { field.value=value; field.checked=checked; }
      suspendedFields=null;
    }
    const canPrepare = hasCapability('payroll.novelty.prepare');
    if ((!canPrepare || limitsChanged) && !pendingWrite) {
      attendancePreparte?.clear(); employeePicker?.close(); monthlyPicker?.close();
      sheetEditor?.clear(); agileDraftRows=[]; agileTemplate=null; clearAgileInput();
      invalidatePreparedDraft();
      if (monthlySubject && canPrepare) byId('legajo').value=monthlySubject.legajo;
    }
    if (payload.sourceFeatures?.attendancePreparte !== true) attendancePreparte?.clear();
    fixedNovelties?.setAccess({capabilities:[...capabilitySet(payload.principal)],principalKey:principalKey(payload.principal)});
    byId('sessionScope').textContent = capabilityText(payload.principal); byId('sessionScope').title = byId('sessionScope').textContent;
    byId('entrySection').hidden = !canPrepare || !mayRestore;
    byId('readOnlySection').hidden = canPrepare;
    byId('maxRows').textContent = String(payload.limits.maxRows);
    const select=byId('payrollType'), current=select.value;
    select.replaceChildren();
    if (handoffRequiresPayrollTypeSelection) {
      const option=document.createElement('option');option.value='';option.textContent='Elegí el tipo de liquidación';option.disabled=true;select.appendChild(option);
    }
    for (const type of payload.limits.payrollTypes) {
      const option=document.createElement('option');option.value=type;option.textContent=TYPE_LABELS[type]||type;select.appendChild(option);
    }
    if ([...select.options].some(option=>option.value===current)) select.value=current;
    if (handoffRequiresPayrollTypeSelection&&!current) select.value='';
    if (nativeSelected()) select.value='monthly';
    renderBatches(); renderMonthlySubject(); revealReviewableLegacyBatches();
    renderAgileRows();sheetEditor?.render();attendancePreparte?.refreshAccess?.();
    byId('pageContent').hidden=false;byId('loadingState').hidden=true;
    if (selectedBatchId && hasCapability('payroll.novelty.nominal.read')) await openBatch(selectedBatchId,{quiet:true});
    if (changed) showMessage('info','La sesión o el ámbito cambió','Se descartó el borrador de la sesión anterior. Elegí nuevamente la persona antes de preparar.');
  } catch(error) {
    if (!error.stale) {
      clearConsulted();
      byId('pageContent').hidden=false;byId('loadingState').hidden=true;
      showMessage('error','No pudimos consultar los lotes anteriores',errorMessage(error));
    }
  } finally { if (!quiet) setBusy(false); }
}

async function openBatch(id, { quiet = false } = {}) {
  if (readBlocked || pageWithdrawn() || !hasCapability('payroll.novelty.read') || !hasCapability('payroll.novelty.nominal.read')) return;
  clearBatchDetail();
  const generation = detailReadVersion;
  if (!quiet) setBusy(true, 'Abriendo lote y auditoría…');
  try {
    const payload = await api(`${API_URL}?resource=detail&version=2&id=${encodeURIComponent(id)}`);
    if (generation !== detailReadVersion || readBlocked || pageWithdrawn()) return;
    if (payload?.data?.id !== id) throw Error('La respuesta corresponde a otro lote.');
    renderBatchDetail(payload);
  } catch (error) {
    if (generation === detailReadVersion && !error.stale) {
      clearBatchDetail();
      showMessage('error', 'No pudimos abrir el lote', errorMessage(error));
    }
  } finally {
    if (!quiet) setBusy(false);
  }
}

async function openRequestedBatch() {
  let id;
  try { id = requestedNoveltyBatch(new URL(location.href).search); }
  catch (error) { showMessage('error', 'No se pudo identificar el lote', error.message); return; }
  if (!id || readBlocked) return;
  if (!hasCapability('payroll.novelty.read') || !hasCapability('payroll.novelty.nominal.read')) {
    showMessage('info', 'Detalle del lote restringido', 'La sesión actual no permite consultar sus filas. No se ejecutó ninguna operación.');
    return;
  }
  await openBatch(id);
}

function transitionInput(batch, command, reasonReference = null) {
  const reasonCode = {
    submit: 'ready_for_review',
    approve: 'validated_for_export',
    reject: byId('rejectReason').value,
    cancel: 'cancelled_by_preparer',
  }[command];
  return {
    batchId: batch.id,
    expectedVersion: Number(batch.version),
    reasonCode,
    reasonReference: ['reject', 'cancel'].includes(command) ? reasonReference : null,
  };
}

function transitionAttempt(batch, command) {
  const reasonCode = command === 'reject' ? byId('rejectReason').value : '';
  const fingerprint = [batch.id, batch.version, command, reasonCode].join('|');
  const existing = pendingTransitionAttempts.get(fingerprint);
  if (existing) return existing;
  const idempotencyKey = crypto.randomUUID();
  const attempt = Object.freeze({
    fingerprint,
    idempotencyKey,
    payload: transitionInput(batch, command, `ref:${idempotencyKey}`),
  });
  pendingTransitionAttempts.set(fingerprint, attempt);
  return attempt;
}

async function applyTransition(batch, command) {
  if (pendingWrite || typeof monthlyLocked !== 'undefined' && monthlyLocked() || readBlocked || pageWithdrawn() || document.body.dataset.busy==='true'
      || batch !== reviewedBatch || selectedBatchId !== batch.id || !batch.allowedCommands.includes(command)) return;
  const generation = detailReadVersion, epoch = requestEpoch, scope = principalKey(bootstrapState.principal);
  const reason = byId('rejectReason').value;
  const stillCurrent = () => generation === detailReadVersion && epoch === requestEpoch
    && !readBlocked && !pageWithdrawn() && reviewedBatch === batch && !pendingWrite;
  let ready = false;
  setBusy(true,'Comprobando el lote completo y los permisos antes de decidir…');
  try {
    const fresh = verifyMonthlyBootstrap(await api(`${API_URL}?resource=bootstrap&version=2`));
    if (!stillCurrent()) return;
    const required = ['approve','reject'].includes(command) ? 'payroll.novelty.approve' : 'payroll.novelty.prepare';
    if (scope !== principalKey(fresh.principal)
        || !['payroll.novelty.read','payroll.novelty.nominal.read',required].every(cap=>hasCapability(cap,fresh.principal))
        || JSON.stringify([...fresh.principal.capabilities].sort()) !== JSON.stringify([...bootstrapState.principal.capabilities].sort())) {
      clearConsulted();
      showMessage('info','El acceso cambió','Actualizá la consulta y revisá el lote con los permisos vigentes. No se envió la decisión.');
      return;
    }
    const current = savedNoveltyBatch((await api(`${API_URL}?resource=detail&version=2&id=${encodeURIComponent(batch.id)}`)).data);
    if (!stillCurrent()) return;
    if (current.id !== batch.id) throw Error('La respuesta corresponde a otro lote.');
    if (!sameNoveltyDecision(batch,current,command) || reason !== byId('rejectReason').value) {
      renderBatchDetail({data:current});
      showMessage('info','El lote cambió','Se muestra la revisión vigente. Revisala antes de volver a decidir; no se envió ninguna operación.');
      return;
    }
    const prompts={submit:'Quedará pendiente de una segunda persona.',approve:'Habilita la exportación de control. No calcula ni paga haberes.',reject:'Quedará rechazado con el motivo seleccionado.',cancel:'Quedará cancelado conservando su historial. No anula una liquidación.'};
    const message = `${actionLabel(command)} · Lote ${batch.id.slice(0,8).toUpperCase()}\nPeríodo ${batch.periodMonth.slice(0,7)} · ${TYPE_LABELS[batch.payrollType]}\nLa decisión abarca las ${batch.rowCount} filas, incluidos los registros fuera del filtro.\n${prompts[command]}\n¿Continuar?`;
    if (!window.confirm(message) || !stillCurrent()) return;
    const attempt=transitionAttempt(batch,command);
    pendingWrite={attempt:monthlyWriteAttempt({url:API_URL+'?version=2',command,payload:attempt.payload,key:attempt.idempotencyKey,scopeKey:scope}),uncertain:false,batchId:batch.id,version:batch.version,contractVersion:batch.contractVersion,requiresNominal:true};
    ready = true;
  } catch (error) {
    if (!error.stale && epoch === requestEpoch) {
      clearBatchDetail();
      showMessage('error','No se pudo comprobar la decisión',errorMessage(error));
    }
  } finally { setBusy(false); }
  if (ready) await sendPendingWrite();
}

async function sendPendingWrite() {
  if (typeof monthlyLocked !== 'undefined' && monthlyLocked()) return;
  const pending=pendingWrite;
  if (!pending || readBlocked || pending.attempt.scopeKey!==principalKey(bootstrapState?.principal) || document.body.dataset.busy==='true') return;
  if ((pending.requiresNominal || pending.contractVersion==='payroll-novelty-batch.v2') && !hasCapability('payroll.novelty.nominal.read')) return;
  const required=['approve','reject'].includes(pending.attempt.command)?'payroll.novelty.approve':'payroll.novelty.prepare';
  if (!hasCapability(required)) return;
  const attempt=pending.attempt, wasUncertain=pending.uncertain;
  setBusy(true,wasUncertain?'Consultando la confirmación del mismo envío…':'Guardando y verificando la operación…');clearMessage();
  try {
    const response=await api(attempt.url,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':attempt.key},body:attempt.body});
    if (pendingWrite!==pending) return;
    const receipt=verifyMonthlyBatch(response.data,{mode:'receipt'});
    if (receipt.contractVersion!==pending.contractVersion || pending.batchId && (receipt.id!==pending.batchId || receipt.version!==pending.version+1)) throw Error('La confirmación no corresponde al envío. Reintentá el mismo intento para verificarlo.');
    if (attempt.command==='prepare') {
      const draft=JSON.parse(attempt.body).payload;
      if (receipt.status!=='draft' || receipt.version!==1 || receipt.periodMonth!==draft.periodMonth || receipt.sourceMode!==draft.sourceMode || receipt.payrollType!==draft.payrollType || receipt.rowCount!==draft.rows.length) throw Error('La confirmación no corresponde al borrador enviado.');
      if (pending.contractVersion==='payroll-novelty-batch.v2' && (receipt.rows[0].subject.contractId!==draft.rows[0].contractId || receipt.rows[0].subject.identityToken!==draft.rows[0].identityToken)) throw Error('La confirmación corresponde a otro vínculo.');
      if(pending.contractVersion==='payroll-novelty-batch.v2')assertNativeMonthlyPrepareReceipt(receipt,draft,pending.reviewedSubject);
    } else if (receipt.status!==({submit:'submitted',approve:'approved',reject:'rejected',cancel:'cancelled'})[attempt.command]) throw Error('La confirmación corresponde a otro estado.');
    pendingWrite=null;pendingTransitionAttempts.clear();applyMonthlyLocks();
    selectedBatchId=hasCapability('payroll.novelty.nominal.read')?receipt.id:null;
    if (attempt.command==='prepare') {
      if (pending.entryMode==='sheet') sheetEditor.clear();
      if (pending.entryMode==='agile') {agileDraftRows=[];agileTemplate=null;clearAgileInput();renderAgileRows();}
      invalidatePreparedDraft();
    }
    showMessage('success',attempt.command==='prepare'?'Lote creado y auditado':'Operación confirmada','La aprobación sólo habilita una exportación de control. No se calculó ni pagó un sueldo.');
    await loadBootstrap({quiet:true});
  } catch(error) {
    if (pendingWrite!==pending) return;
    // A later denial cannot disprove a previous commit whose response was lost.
    const definitive=!wasUncertain&&!error.stale&&[400,404,409,422].includes(error.status);
    if (definitive) {pendingWrite=null;applyMonthlyLocks();}
    else pending.uncertain=true;
    if (!error.stale) showMessage('error',pendingWrite?'La confirmación del envío está pendiente':'No se pudo guardar la operación',pendingWrite?'El contenido y la clave siguen conservados. Reintentá el mismo envío; no se creará otra solicitud.':errorMessage(error));
  } finally { setBusy(false); }
}

async function exportBatch(id, format) {
  if (typeof monthlyLocked !== 'undefined' && monthlyLocked()) return;
  if (pendingWrite || readBlocked || document.body.dataset.busy==='true') return;
  setBusy(true, 'Preparando exportación aprobada…');
  try {
    const payload = await api(`${API_URL}?resource=export&version=2&id=${encodeURIComponent(id)}`);
    if (payload.contractVersion !== (payload.data?.contractVersion === 'payroll-novelty-batch.v2' ? 'payroll-novelty-export.v2' : 'payroll-novelty-export.v1')
        || payload.approvalEffect !== 'export_only') {
      throw new Error('La exportación no declara su alcance seguro.');
    }
    verifyMonthlyBatch(payload.data,{mode:'export'});
    if (payload.data.id!==id) throw Error('La exportación corresponde a otro lote.');
    const isExcel = format === 'xlsx';
    const native = payload.data.contractVersion==='payroll-novelty-batch.v2';
    const fileName = isExcel
      ? downloadPayrollNoveltyXlsx(payload.data)
      : downloadPayrollNoveltyCsv(payload.data);
    showMessage(
      'success',
      `${native ? isExcel ? 'Excel de control' : 'CSV de control' : isExcel ? 'Excel de revisión' : 'CSV técnico'} descargado`,
      `${fileName}. ${native ? 'Control del registro propio. No liquida haberes ni es un formato homologado de importación.' : 'La salida no confirma importación en GRH ni cálculo de haberes.'}`,
    );
  } catch (error) {
    showMessage('error', 'No se pudo exportar el lote', errorMessage(error));
  } finally {
    setBusy(false);
  }
}

function updateMode() {
  if (pendingWrite) return;
  if (monthlyContractId) document.querySelector('[name="sourceMode"][value="individual"]').checked=true;
  employeePicker?.close();
  const mode = document.querySelector('[name="sourceMode"]:checked')?.value;
  byId('individualFields').hidden = !['individual', 'agile'].includes(mode);
  byId('bulkFields').hidden = mode !== 'bulk';
  byId('agilePanel').hidden = mode !== 'agile';
  byId('sheetFields').hidden = mode !== 'sheet';
  renderAgileRows();
  invalidatePreparedDraft();
  applyMonthlyLocks();
}

function renderAgileRows() {
  const host = byId('agileRows');
  if (!host) return;
  host.replaceChildren();
  const visibleRows = filterAgileRows(agileDraftRows, byId('agileSearch').value);
  visibleRows.forEach(({ row, index }) => {
    const tr = document.createElement('tr');
    for (const value of [
      index + 1,
      row.legajo,
      row.conceptSourceId,
      row.quantityDecimal ?? '—',
      moneyFromCents(row.amountCents),
      row.observation || '—',
    ]) {
      const td = document.createElement('td');
      td.textContent = String(value);
      tr.appendChild(td);
    }
    const action = document.createElement('td');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button compact';
    remove.dataset.agileRemove = String(index);
    remove.textContent = 'Quitar';
    remove.setAttribute('aria-label', `Quitar fila ${index + 1}, legajo ${row.legajo}`);
    action.appendChild(remove);
    tr.appendChild(action);
    host.appendChild(tr);
  });
  if (agileDraftRows.length && !visibleRows.length) {
    const tr = document.createElement('tr'), td = document.createElement('td');
    td.colSpan = 7;
    td.textContent = 'Sin coincidencias. El lote conserva todos los legajos agregados.';
    tr.appendChild(td); host.appendChild(tr);
  }
  byId('agileVisibleCount').textContent = `${visibleRows.length} visibles de ${agileDraftRows.length} legajos en el lote. Buscar no cambia lo que se guardará.`;
  byId('agileCount').textContent = `${agileDraftRows.length} fila${agileDraftRows.length === 1 ? '' : 's'} preparada${agileDraftRows.length === 1 ? '' : 's'}.`;
  byId('agileEmpty').hidden = agileDraftRows.length > 0;
  byId('agileTable').hidden = agileDraftRows.length === 0;
  byId('agileClearButton').disabled = agileDraftRows.length === 0 || document.body.dataset.busy === 'true';
  byId('agileAddButton').disabled = agileDraftRows.length >= MAX_ROWS || document.body.dataset.busy === 'true';
  const hasRows = agileDraftRows.length > 0;
  for (const fieldId of AGILE_TEMPLATE_FIELD_IDS) byId(fieldId).disabled = hasRows;
  for (const radio of document.querySelectorAll('[name="sourceMode"]')) {
    radio.disabled = hasRows && radio.value !== 'agile';
  }
  if(sheetEditor?.boundPeriod()){byId('periodMonth').disabled=true;byId('payrollType').disabled=true;for(const radio of document.querySelectorAll('[name=sourceMode]'))radio.disabled=radio.value!=='sheet';}
  syncAmountEntry();
  byId('agileTemplateLock').hidden = !hasRows;
  byId('agileTemplateLock').textContent = hasRows
    ? `Plantilla bloqueada: ${agileTemplate?.periodMonth || '—'} · ${TYPE_LABELS[agileTemplate?.payrollType] || agileTemplate?.payrollType || '—'}. Vaciá la lista para cambiar período, tipo o datos comunes.`
    : '';
  renderAgileList();
  if (document.body.dataset.busy === 'true') {
    byId('entrySection').querySelectorAll('input, select, textarea, button').forEach(field => { field.disabled = true; });
  }
}

function agileMaximum() {
  const limit = bootstrapState?.limits?.maxRows;
  return Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, MAX_ROWS) : MAX_ROWS;
}

function clearAgileInput() {
  byId('agileLegajos').value = '';
  byId('agileSearch').value = '';
  byId('legajo').value = '';
  if (byId('pickedLegajoName')) byId('pickedLegajoName').textContent = '';
  byId('agileListIssues').replaceChildren();
}

function renderAgileList() {
  const analysis = analyzeLegajoList(byId('agileLegajos').value, agileDraftRows.map(row => row.legajo), agileMaximum());
  const issues = byId('agileListIssues'); issues.replaceChildren();
  for (const issue of analysis.issues) {
    const li = document.createElement('li');
    li.textContent = (issue.position === null ? '' : `Posición ${issue.position}: `) + issue.message;
    issues.appendChild(li);
  }
  issues.hidden = !analysis.issues.length;
  byId('agileLegajos').setAttribute('aria-invalid', String(analysis.issues.length > 0));
  byId('agileListStatus').textContent = analysis.issues.length
    ? `${analysis.issues.length} incidencia(s). No se agregará ninguna parte de esta lista hasta corregirla.`
    : analysis.count ? `${analysis.count} legajos listos para agregar · ${analysis.remaining} lugares disponibles.`
      : `Hasta ${analysis.remaining} legajos más. El texto debe contener únicamente números de legajo.`;
  const busy = document.body.dataset.busy === 'true';
  byId('agileListAddButton').textContent = analysis.ready ? `Agregar ${analysis.count} legajo${analysis.count === 1 ? '' : 's'} al lote` : 'Agregar lista al lote';
  byId('agileListAddButton').disabled = !analysis.ready || busy || !hasCapability('payroll.novelty.prepare');
  byId('agileListResetButton').disabled = !byId('agileLegajos').value || busy;
  byId('agileLegajos').disabled = busy;
  const values = agileTemplate?.commonValues;
  const summary = byId('agileCommonSummary'); summary.replaceChildren();
  const rawAmount = values ? values[4] : (byId('manualAmountEnabled').checked || byId('forced').checked ? byId('amountArs').value : '');
  let amountLabel = 'No informado';
  if (rawAmount) {
    try { amountLabel = moneyFromCents(amountToCents(rawAmount)); }
    catch { amountLabel = 'Revisar importe'; }
  }
  const common = [
    ['Período', (agileTemplate?.periodMonth || byId('periodMonth').value).slice(0, 7) || 'Por completar'],
    ['Liquidación', TYPE_LABELS[agileTemplate?.payrollType || byId('payrollType').value] || 'Por completar'],
    ['Concepto', values ? values[0] : byId('conceptSourceId').value || 'Por completar'],
    ['Unidades', (values ? values[3] : byId('quantityDecimal').value) || 'No informadas'],
    ['Importe por legajo', amountLabel],
    ['Forzado', (values ? values[8] === 'SI' : byId('forced').checked) ? 'Sí · requiere fundamento' : 'No'],
  ];
  for (const [label, value] of common) {
    const cell = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value; cell.append(dt, dd); summary.appendChild(cell);
  }
}

function assertAgilePreparation() {
  if (document.body.dataset.busy === 'true' || !hasCapability('payroll.novelty.prepare')
      || document.querySelector('[name="sourceMode"]:checked')?.value !== 'agile') {
    throw new Error('La carga rápida no está habilitada para esta sesión.');
  }
}

function addAgileList() {
  clearMessage();
  try {
    assertAgilePreparation();
    if (byId('legajo').value.trim()) throw new Error('El campo Legajo de arriba tiene un número pendiente. Agregalo de a uno o limpiá ese campo antes de agregar la lista.');
    const periodMonth = agileTemplate?.periodMonth || exactMonth(byId('periodMonth').value, 'Período');
    const payrollType = agileTemplate?.payrollType || byId('payrollType').value;
    if (!bootstrapState.limits.payrollTypes.includes(payrollType)) throw new Error('El tipo de liquidación no está habilitado.');
    const commonValues = agileTemplate?.commonValues || currentEntryValues().slice(1);
    const nextRows = appendLegajoList({ raw: byId('agileLegajos').value, existingRows: agileDraftRows,
      commonValues, periodMonth, parseRow: rowFromValues, maximum: agileMaximum() });
    duplicateCheck(nextRows);
    const added = nextRows.length - agileDraftRows.length;
    agileDraftRows = nextRows;
    if (!agileTemplate) agileTemplate = { periodMonth, payrollType, commonValues: [...commonValues] };
    byId('agileLegajos').value = '';
    byId('agileSearch').value = '';
    invalidatePreparedDraft(); renderAgileRows();
    showMessage('success', `${added} legajos agregados al lote`, 'Se aplicó la misma novedad a todos. Revisá la lista y presioná Validar y previsualizar; todavía no se guardó nada.');
    byId('preflightButton').focus();
  } catch (error) {
    invalidatePreparedDraft(); renderAgileList();
    showMessage('error', 'No se agregó la lista', errorMessage(error));
  }
}

function addAgileRow() {
  clearMessage();
  try {
    assertAgilePreparation();
    if (byId('agileLegajos').value.trim()) throw new Error('Hay una lista pendiente. Agregá la lista o limpiá su texto antes de agregar un legajo de a uno.');
    if (agileDraftRows.length >= agileMaximum()) throw new Error(`La carga rápida admite hasta ${agileMaximum()} filas.`);
    const periodMonth = exactMonth(byId('periodMonth').value, 'Período');
    const payrollType = byId('payrollType').value;
    const allowedTypes = bootstrapState?.limits?.payrollTypes || [];
    if (!allowedTypes.includes(payrollType)) throw new Error('El tipo de liquidación no está habilitado.');
    const enteredValues = currentEntryValues();
    const commonValues = agileTemplate?.commonValues || enteredValues.slice(1);
    const row = rowFromValues([enteredValues[0], ...commonValues], agileDraftRows.length + 1, periodMonth);
    const nextRows = [...agileDraftRows, row];
    duplicateCheck(nextRows);
    agileDraftRows = nextRows;
    if (!agileTemplate) {
      agileTemplate = { periodMonth, payrollType, commonValues: [...commonValues] };
    }
    byId('legajo').value = '';
    byId('pickedLegajoName').textContent = '';
    invalidatePreparedDraft();
    renderAgileRows();
    showMessage('success', 'Legajo agregado a la carga rápida', 'Los demás datos quedaron listos para reutilizar. La lista todavía no fue enviada al servidor.');
    byId('legajo').focus();
  } catch (error) {
    showMessage('error', 'No se pudo agregar el legajo', errorMessage(error));
  }
}

function clearAgileRows() {
  agileDraftRows = [];
  agileTemplate = null;
  clearAgileInput();
  invalidatePreparedDraft();
  renderAgileRows();
  showMessage('success', 'Carga rápida vaciada', 'No se creó ni modificó ningún lote en el servidor.');
}

function removeAgileRow(index) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= agileDraftRows.length) return;
  agileDraftRows = agileDraftRows.filter((_, rowIndex) => rowIndex !== index)
    .map((row, rowIndex) => ({ ...row, rowOrdinal: rowIndex + 1 }));
  if (!agileDraftRows.length) agileTemplate = null;
  invalidatePreparedDraft();
  renderAgileRows();
}

function preflight() {
  if (pendingWrite || readBlocked || document.body.dataset.busy === 'true' || !hasCapability('payroll.novelty.prepare')) return;
  clearEntryValidation();
  clearMessage();
  try {
    preparedEntryMode = document.querySelector('[name="sourceMode"]:checked')?.value || null;
    preparedDraft = buildDraft();
    preparedDraftKey = crypto.randomUUID();
    renderPreflight(preparedDraft);
    showMessage('success', 'Validación previa superada', 'El servidor volverá a validar legajo, binding, duplicados y capacidades antes de crear el lote.');
  } catch (error) {
    invalidatePreparedDraft();
    if (error instanceof NoveltyReviewError) issuesPanel.show(error);
    showMessage('error', 'Revisá la carga', errorMessage(error));
    if (error.entryField && ['individual', 'agile'].includes(document.querySelector('[name="sourceMode"]:checked')?.value)) {
      const field = byId(error.entryField);
      if (field && !field.disabled) {
        invalidEntryField = error.entryField;
        field.setAttribute('aria-invalid', 'true'); field.setAttribute('aria-errormessage', 'messageHost'); field.focus();
      }
    }
    applyMonthlyLocks();
  }
}

async function prepare() {
  if (!preparedDraft || pendingWrite || typeof monthlyLocked !== 'undefined' && monthlyLocked() || readBlocked || document.body.dataset.busy==='true' || !hasCapability('payroll.novelty.prepare')) return;
  if (!preparedDraftKey) preparedDraftKey=crypto.randomUUID();
  const native=Object.hasOwn(preparedDraft.rows[0]||{},'contractId');
  if (native&&!canUseMonthlySubject()) return;
  const review=preparedNativeReview,epoch=requestEpoch;
  if(native){
    if(!review||!nativeMonthlyReview.confirmed(review)||review.scopeKey!==principalKey(bootstrapState.principal))return;
    let ready=false;setBusy(true,'Comprobando el acceso y la persona antes de guardar…');
    try{
      const fresh=verifyMonthlyBootstrap(await api(API_URL+'?resource=bootstrap&version=2'));
      if(fresh.principal && (principalKey(fresh.principal)!==review.scopeKey||!['payroll.novelty.prepare','payroll.novelty.nominal.read'].every(cap=>hasCapability(cap,fresh.principal)))){
        clearConsulted();showMessage('error','El acceso cambió','Actualizá la consulta. No se creó el lote.');return;
      }
      if(JSON.stringify(fresh.limits)!==JSON.stringify(bootstrapState.limits)){invalidatePreparedDraft();showMessage('error','Cambió la preparación habilitada','Actualizá la consulta y revisá nuevamente la novedad.');return;}
      const subject=verifyMonthlyEmployee(await api(API_URL+'?resource=employee&version=2&contractId='+encodeURIComponent(review.subject.contractId)),review.subject.contractId);
      if(epoch!==requestEpoch||readBlocked||pageWithdrawn()||preparedNativeReview!==review)return;
      if(!sameNativeMonthlySubject(review.subject,subject)){monthlySubject=subject;byId('legajo').value=subject.legajo;invalidatePreparedDraft();renderMonthlySubject();showMessage('error','La persona o el vínculo cambió','Conservamos los datos de la novedad. Validá y revisá nuevamente antes de guardar.');return;}
      ready=true;
    }catch(error){if(!error.stale){monthlySubject=null;invalidatePreparedDraft();renderMonthlySubject();showMessage('error','No se pudo comprobar la preparación',errorMessage(error));}}
    finally{setBusy(false);}
    if(!ready||epoch!==requestEpoch||readBlocked||pageWithdrawn()||preparedNativeReview!==review)return;
  }
  pendingWrite={attempt:monthlyWriteAttempt({url:API_URL+(native?'?version=2':''),command:'prepare',payload:preparedDraft,key:preparedDraftKey,scopeKey:native?review.scopeKey:principalKey(bootstrapState.principal)}),uncertain:false,entryMode:preparedEntryMode,contractVersion:native?'payroll-novelty-batch.v2':'payroll-novelty-batch.v1',...(native?{reviewedSubject:review.subject}:{})};
  await sendPendingWrite();
}

function cancelFileRead() {
  fileReadVersion++;
  const reader = pendingFileReader;
  pendingFileReader = null;
  if (reader?.readyState === 1) reader.abort();
}

function handleFile(event) {
  cancelFileRead();
  invalidatePreparedDraft(event);
  const file = event.target.files?.[0];
  if (!file) return;
  byId('bulkSource').value = '';
  if (file.size === 0 || file.size > 480 * 1024 || !/\.(csv|txt)$/i.test(file.name)) {
    showMessage('error', 'Archivo no admitido', 'Usá un TXT o CSV de hasta 480 KiB y hasta 2.000 filas, según la capacidad habilitada. Elegí su formato; no se conserva una previsualización anterior.');
    event.target.value = '';
    return;
  }
  const reader = new FileReader(), version = fileReadVersion, encoding = txtOptions.options().encoding;
  pendingFileReader = reader;
  showMessage('info', 'Leyendo el archivo…', 'Todavía no se validó ni guardó ninguna fila.');
  reader.addEventListener('load', () => {
    if (version !== fileReadVersion || pendingFileReader !== reader) return;
    pendingFileReader = null;
    try {
      if (readBlocked || !hasCapability('payroll.novelty.prepare')) return;
      const text = decodeNoveltyInput(new Uint8Array(reader.result), {name:file.name,encoding});
      byId('bulkSource').value = text;
      invalidatePreparedDraft();
      showMessage('success', 'Archivo leído, sin guardar', 'Presioná Validar y previsualizar para revisar todas las filas.');
    } catch {
      byId('bulkSource').value = '';
      showMessage('error', 'Codificación no válida', 'La codificación o el contenido no es válido. Elegí UTF-8 o Windows-1252 según el original y volvé a cargarlo. No se reemplazaron caracteres ni importes.');
    }
  });
  reader.addEventListener('error', () => {
    if (version !== fileReadVersion) return;
    pendingFileReader = null;
    showMessage('error', 'No se pudo leer el archivo', 'Seleccioná nuevamente el TXT o CSV con su codificación correcta.');
  });
  reader.readAsArrayBuffer(file);
}

async function logout() {
  clearConsulted(); discardLocalDraft({preservePending:false});
  attendancePreparte?.clear();
  employeePicker?.close();
  sheetEditor?.clear();
  invalidatePreparedDraft();
  try {
    await fetch('/api/internal-auth', { method: 'DELETE', credentials: 'same-origin' });
  } finally {
    sessionStorage.removeItem('mjunin_user');
    location.replace(globalThis.MuniControlRoutes.canonicalHref('login.html'));
  }
}

function consumePayrollNoveltyHandoff() {
  let raw = null;
  try {
    raw = sessionStorage.getItem(PAYROLL_NOVELTY_HANDOFF_KEY);
    sessionStorage.removeItem(PAYROLL_NOVELTY_HANDOFF_KEY);
  } catch {
    return false;
  }
  if (!raw) return false;

  let handoff;
  try {
    handoff = JSON.parse(raw);
  } catch {
    return false;
  }
  const createdAt = Number(handoff?.createdAt);
  const age = Date.now() - createdAt;
  const legajo = String(handoff?.legajo || '').trim();
  const periodMonth = String(handoff?.periodMonth || '').trim();
  const payrollType = String(handoff?.payrollType || '').trim();
  if (!Number.isSafeInteger(createdAt) || age < 0 || age > PAYROLL_NOVELTY_HANDOFF_MAX_AGE_MS
      || !/^(?:0|[1-9]\d{0,19})$/.test(legajo)
      || !/^20(?:0[8-9]|[1-9]\d)-(?:0[1-9]|1[0-2])$/.test(periodMonth)
      || (payrollType && !Object.hasOwn(TYPE_LABELS, payrollType))) {
    return false;
  }

  const individualMode = document.querySelector('[name="sourceMode"][value="individual"]');
  if (individualMode) individualMode.checked = true;
  byId('legajo').value = legajo;
  byId('periodMonth').value = periodMonth;
  handoffRequiresPayrollTypeSelection = !payrollType;
  byId('payrollType').value = payrollType;
  updateMode();
  invalidatePreparedDraft();
  showMessage(
    'success',
    'Legajo y período preparados',
    payrollType
      ? 'Completá concepto, unidades o importe y revisá la novedad. Nada fue enviado automáticamente.'
      : 'Elegí el tipo de liquidación, completá la novedad y revisala. El código de origen no se convirtió automáticamente.',
  );
  return true;
}

function syncAmountEntry() {
  const toggle=byId('manualAmountEnabled'),forced=byId('forced').checked,locked=agileDraftRows.length>0;
  if(forced)toggle.checked=true;
  toggle.disabled=forced||locked;
  const policy=amountEntryPolicy({manual:toggle.checked,forced,value:byId('amountArs').value});
  byId('manualAmountFields').hidden=!policy.enabled;
  byId('amountArs').disabled=!policy.enabled||locked;
  byId('amountArs').required=policy.required;
  if(!policy.enabled)byId('amountArs').value='';
  byId('amountPolicyHelp').textContent=forced?'Importe forzado: necesita el importe, un motivo y la aprobación de otra persona.':policy.enabled?'Importe informado a mano. Se guarda con su origen y su revisión.':'Lo habitual es cargar concepto y unidades: el importe lo calcula la liquidación. Si no informás un importe, queda vacío; no se toma como cero.';
  applyMonthlyLocks();
}

function legacyNoveltyOperationPending() {
  // Each tool seals pending before its mutating POST and retains it until an acknowledged or definitive outcome.
  // busy/locked/inFlight also include GET, comparison and preview-only work; they do not identify an unconfirmed write.
  return Boolean(pendingWrite)
    || [monthlyDecisions, monthlyAnnul, monthlyCorrection].some(tool => Boolean(tool?.hasPending?.()));
}

function revealReviewableLegacyBatches() {
  if (pageWithdrawn() || readBlocked || !['payroll.novelty.read','payroll.novelty.nominal.read','payroll.novelty.approve'].every(capability => hasCapability(capability))) return false;
  const batches = Array.isArray(bootstrapState?.batches) ? bootstrapState.batches : [];
  const reviewable = batches.some(batch => batch.status === 'submitted' && Array.isArray(batch.allowedCommands)
    && batch.allowedCommands.some(command => command === 'approve' || command === 'reject'));
  // Lotes esperando una decisión: se marca «Ver y cancelar lotes guardados» (o se abre, si la persona todavía no eligió).
  if (reviewable) { globalThis.mcNoveltyAreaAttention?.('lotes'); byId('noveltyReferenceWorkspace').open = true; }
  return reviewable;
}

// Links from «Pendientes de aprobación» land on the list itself: the page loads above it, so wait for the bootstrap.
function revealBatchList() {
  const section = byId('lotes'); if (!section) return;
  byId('noveltyReferenceWorkspace').open = true;
  requestAnimationFrame(() => {
    section.scrollIntoView({ behavior: 'auto', block: 'start' });
    section.classList.remove('is-arrived'); void section.offsetWidth; section.classList.add('is-arrived');
    byId('batchesTitle')?.setAttribute('tabindex', '-1'); byId('batchesTitle')?.focus({ preventScroll: true });
  });
}

function refreshNoveltyWorkspace() {
  const reference = byId('noveltyReferenceWorkspace');
  const ownPending = Boolean(ownBulkNovelties?.hasPending?.()), legacyPending = legacyNoveltyOperationPending();
  if (ownPending && legacyPending) {
    reference.open = true;
    showMessage('info', 'Hay envíos pendientes en ambos espacios', 'Ambos intentos conservan su contenido y clave. No se actualizó ni reenvió ninguno: revisá y recuperá cada uno desde su espacio antes de iniciar otro envío.');
    return;
  }
  // refresh only rechecks access and reads the own bootstrap; recovery/retry remains a separate explicit action.
  if (ownPending) return ownBulkNovelties.refresh();
  if (legacyPending) reference.open = true;
  return reference.open ? loadBootstrap() : ownBulkNovelties?.refresh();
}

function keepPendingLegacyVisible(event) {
  const disclosure = event.currentTarget;
  if (disclosure.open || !legacyNoveltyOperationPending()) return;
  disclosure.open = true;
  showMessage('info', 'Hay una operación pendiente', 'Usá Detener o Recuperar según corresponda. Plegar no cancela la operación ni modifica el envío original.');
}

function initialize() {
  attachConceptHelp(byId('conceptSourceId'));attachCostCenterHelp(byId('costCenterSourceId'));
  txtOptions = mountNoveltyTxtOptions(byId('bulkImportOptions'), ({encodingChanged}) => {
    invalidatePreparedDraft();
    if (encodingChanged) { byId('bulkSource').value='';byId('bulkFile').value='';showMessage('info','Codificación cambiada','Cargá nuevamente el archivo para decodificar sus bytes con la opción elegida.'); }
  });
  fixedNovelties = mountFixedNovelties(byId('fixedNovelties'), locked => {fixedLocked=locked;applyMonthlyLocks();});
  {const host=byId('ownNativeBulkNovelties');if(host){const head=document.querySelector('#pageContent > .page-head');if(head){const callout=document.createElement('section');callout.id='para-aprobar';(document.querySelector('[data-novedades-tabs]')??head).after(callout);mountApproverBanner(callout);}const quick=document.createElement('section');quick.id='aprobar';host.before(quick);mountQuickApprovals(quick);const sac=document.createElement('section');sac.id='aguinaldo';host.before(sac);mountSacPrepare(sac);const doc=document.createElement('section');doc.id='docentes';host.before(doc);import('./docentes-enable-panel.js').then(m=>m.mountDocentesEnable(doc)).catch(()=>doc.remove());const dec=document.createElement('section');dec.id='diciembre';host.before(dec);import('./diciembre-2026-panel.js').then(m=>m.mountDecemberPrepare(dec)).catch(()=>dec.remove());const ag=document.createElement('section');ag.id='arraigo-garantia';host.before(ag);import('./arraigo-garantia-panel.js').then(m=>m.mountArraigoGarantia(ag)).catch(()=>ag.remove());const grh=document.createElement('section');grh.id='convivencia-grh';host.before(grh);import('./grh-coexistence-panel.js').then(m=>m.mountGrhCoexistence(grh)).catch(()=>grh.remove());const target=location.hash&&document.getElementById(location.hash.slice(1));if(target&&['aprobar','aguinaldo','docentes','diciembre','arraigo-garantia','convivencia-grh'].includes(target.id))requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));}}
  ownBulkNovelties = mountOwnPayrollNovelties(byId('ownNativeBulkNovelties'), locked => {if(ownBulkLocked!==locked){ownBulkLocked=locked;applyMonthlyLocks();}});
  employeePicker = createEmployeePicker({
    canUse: () => !pendingWrite && !monthlyContractId && document.body.dataset.busy !== 'true' && !byId('entrySection').hidden && hasCapability('payroll.novelty.prepare'),
    selectionIssue:item=>noveltySelectionIssue(item,{mode:document.querySelector('[name="sourceMode"]:checked')?.value,canUseNative:directoryAllowed&&canUseMonthlySubject()}),
    onDirectoryInvalidated: () => { byId('pickedLegajoName').textContent = ''; sheetEditor?.clearLookupLabels(); },
  });
  monthlyPicker = createEmployeePicker({instanceId:'nativeMonthlyPicker',
    canUse:()=>directoryAllowed && canUseMonthlySubject() && !pendingWrite && document.body.dataset.busy!=='true',
    onDirectoryInvalidated:()=>{monthlyPicker?.close();directoryAllowed=false;applyMonthlyLocks();},
  });
  byId('nativeMonthlyPick').addEventListener('click',()=>{
    if (pendingWrite || !directoryAllowed || !canUseMonthlySubject()) return;
    if ((agileDraftRows.length || sheetEditor?.values()?.length || byId('bulkSource').value.trim()) && !window.confirm('La elección individual requiere vaciar la planilla o el archivo pendiente. ¿Continuar?')) return;
    try {monthlyPicker.open({onUse:items=>{
      if(pendingWrite)throw Error('Hay un envío pendiente de confirmación.');
      agileDraftRows=[];agileTemplate=null;sheetEditor?.clear();byId('bulkSource').value='';byId('bulkFile').value='';
      void chooseMonthlySubject(items[0].contractId);
    }});}catch(error){showMessage('error','No se pudo abrir la búsqueda',errorMessage(error));}
  });
  byId('nativeMonthlyRefresh').addEventListener('click',()=>chooseMonthlySubject(monthlyContractId));
  byId('nativeMonthlyClear').addEventListener('click',()=>{
    if(pendingWrite||readBlocked||document.body.dataset.busy==='true')return;
    if(!window.confirm('¿Quitar el vínculo elegido? Se conservarán el concepto y los importes; elegí nuevamente el legajo.'))return;
    monthlySubject=null;monthlyContractId=null;lookupEpoch++;
    byId('legajo').value='';byId('legajo').disabled=false;byId('pickLegajoButton').disabled=false;byId('payrollType').disabled=false;
    document.querySelectorAll('[name="sourceMode"]').forEach(radio=>{radio.disabled=false;});
    invalidatePreparedDraft();updateMode();renderMonthlySubject();applyMonthlyLocks();
  });
  byId('nativeMonthlyRetry').addEventListener('click',()=>sendPendingWrite());
  sheetEditor = mountNoveltySheet(byId('sheetFields'), {
    onChange: () => { invalidatePreparedDraft(); renderAgileRows(); },
    pickEmployees: options => employeePicker.open(options),
    maximumRows: agileMaximum,
  });
  attendancePreparte = mountAttendancePreparte(byId('attendancePreparte'), {
    canUse: () => !pendingWrite && !monthlyContractId && document.body.dataset.busy !== 'true' && !byId('entrySection').hidden &&
      hasCapability('payroll.novelty.prepare') && bootstrapState?.sourceFeatures?.attendancePreparte===true,
    unavailableReason: () => hasCapability('payroll.novelty.prepare') && bootstrapState && bootstrapState.sourceFeatures?.attendancePreparte!==true ? 'source' : null,
    period: () => byId('periodMonth').value,
    payrollType: () => byId('payrollType').value,
    onDenied: error => { if(error.status===401){sheetEditor.clear();invalidatePreparedDraft();location.replace(LOGIN_URL);} },
    onUse: ({rows,period}) => {
      if(pendingWrite || monthlyContractId || document.body.dataset.busy==='true' || !hasCapability('payroll.novelty.prepare') || preparedDraft)
        throw Error('Finalizá o invalidá la revisión previa antes de agregar el preparte.');
      if(agileDraftRows.length || byId('periodMonth').value!==period || byId('payrollType').value!=='monthly')
        throw Error('El período, el tipo o una carga rápida pendiente impiden agregar este preparte.');
      sheetEditor.appendPreparte(rows,period);
      document.querySelector('[name="sourceMode"][value="sheet"]').checked=true;
      updateMode();byId('sheetFields').scrollIntoView({block:'start'});
    },
  });
  byId('periodMonth').addEventListener('change',()=>attendancePreparte.periodChanged());
  byId('periodMonth').addEventListener('input',()=>attendancePreparte.periodChanged());
  byId('payrollType').addEventListener('change',()=>attendancePreparte.periodChanged());
  byId('pickLegajoButton').addEventListener('click', () => {
    try { employeePicker.open({onUse: items => {
      if (byId('legajo').disabled) throw Error('La carga cambió. Volvé a abrir la búsqueda.');
      if(items[0].recordOrigin==='MUNICONTROL'){
        const issue=noveltySelectionIssue(items[0],{mode:document.querySelector('[name="sourceMode"]:checked')?.value,canUseNative:directoryAllowed&&canUseMonthlySubject()});
        if(issue)throw Error(issue);
        if(byId('payrollType').value!=='monthly'&&!window.confirm('Las altas propias admiten una novedad individual mensual. ¿Cambiar el tipo a Mensual y verificar este vínculo? Se conservan el concepto, las unidades y el importe.'))throw Error('Se conservó la carga anterior. Elegí Mensual para preparar una novedad de esta alta propia.');
        void chooseMonthlySubject(items[0].contractId,'MUNICONTROL');return;
      }
      byId('legajo').value = items[0].legajo;
      byId('legajo').dispatchEvent(new Event('input', {bubbles:true}));
      byId('pickedLegajoName').textContent = (items[0].nombre || 'Nombre no informado') + ' · ' + (items[0].sector || 'Sector no informado');
    }}); } catch(error) { showMessage('error','No se pudo abrir el directorio',errorMessage(error)); }
  });
  byId('legajo').addEventListener('input', () => { byId('pickedLegajoName').textContent = ''; });
  byId('agilePickButton').addEventListener('click', () => {
    try {
      const analysis = analyzeLegajoList(byId('agileLegajos').value, agileDraftRows.map(row => row.legajo), agileMaximum());
      if (analysis.issues.length) throw Error('Corregí primero las incidencias de la lista escrita.');
      const pending = byId('agileLegajos').value.trim().split(/[\s,;]+/).filter(Boolean);
      const initial = byId('agileLegajos').value;
      employeePicker.open({multiple:true, maximum:agileMaximum()-agileDraftRows.length-pending.length,
        excluded:[...agileDraftRows.map(row=>row.legajo), ...pending], onUse:items=>{
          if(byId('agileLegajos').value !== initial || document.querySelector('[name="sourceMode"]:checked')?.value !== 'agile') throw Error('La lista cambió. Volvé a abrir la búsqueda.');
          byId('agileLegajos').value = [...pending,...items.map(item=>item.legajo)].join('\n');
          byId('agileLegajos').dispatchEvent(new Event('input',{bubbles:true}));
          showMessage('success','Legajos seleccionados, sin guardar','Revisá la lista y presioná Agregar lista al lote. Todavía no se creó ninguna novedad.');
        }});
    }catch(error){showMessage('error','Revisá la selección de legajos',errorMessage(error));}
  });
  reviewPanel = mountNoveltyReviewPanel(byId('previewPanel'));
  savedReviewPanel = mountNoveltyReviewPanel(byId('savedReviewPanel'), {saved:true, issueLabel});
  monthlyDecisions = mountMonthlyDecisions(byId('monthlyDecisions'), {
    request:api, renderList:()=>{renderBatches();applyMonthlyLocks();}, onLockChange:applyMonthlyLocks,
    onChanged:()=>loadBootstrap({quiet:true}),
    onAccessInvalidated:()=>{clearConsulted();showMessage('info','El acceso cambió','Se retiraron los datos consultados. Actualizá para verificar los permisos y recuperar únicamente el envío original, si quedó pendiente.');},
    externalLocked:()=>readBlocked || Boolean(pendingWrite) || Boolean(monthlyAnnul?.locked()) || Boolean(monthlyCorrection?.locked()) || document.body.dataset.busy==='true',
  });
  monthlyAnnul = mountMonthlyAnnul(byId('monthlyAnnul'), {
    request:api, onLockChange:applyMonthlyLocks, onChanged:()=>loadBootstrap({quiet:true}),
    onAccessInvalidated:()=>{clearConsulted();showMessage('info','El acceso cambió','Se retiraron los datos. Actualizá para verificar permisos y recuperar sólo el envío original, si quedó pendiente.');},
    externalLocked:()=>readBlocked || Boolean(pendingWrite) || Boolean(monthlyDecisions?.locked()) || Boolean(monthlyCorrection?.locked()) || document.body.dataset.busy==='true',
  });
  monthlyCorrection = mountMonthlyCorrection(byId('monthlyCorrection'), {
    request:api, onLockChange:applyMonthlyLocks, onChanged:()=>loadBootstrap({quiet:true}),
    onAccessInvalidated:()=>{clearConsulted();showMessage('info','El acceso cambió','Se retiraron los datos. Actualizá para verificar permisos y recuperar sólo el envío original, si quedó pendiente.');},
    externalLocked:()=>readBlocked || Boolean(pendingWrite) || Boolean(monthlyDecisions?.locked()) || Boolean(monthlyAnnul?.locked()) || document.body.dataset.busy==='true',
  });
  issuesPanel = mountNoveltyIssues(byId('noveltyIssuesPanel'));
  // Leaving the page withdraws what was consulted. Coming back, or opening this block while it is withdrawn, checks the access and
  // reads it again by itself: nobody has to find «Actualizar» to get the screen back. It is only a read. An unconfirmed send keeps
  // its content and key, and consulting or resending it stays an explicit action; with a send pending in both spaces nothing is
  // read, as with «Actualizar».
  const reconsult = () => {
    if (pageWithdrawn() || !readBlocked) return;
    if (ownBulkNovelties?.hasPending?.() && legacyNoveltyOperationPending()) return refreshNoveltyWorkspace();
    return loadBootstrap({ quiet: true });
  };
  document.addEventListener(PAGE_PRIVACY_EVENT, () => { if (pageWithdrawn()) clearConsulted(); else reconsult(); });
  byId('noveltyReferenceWorkspace').addEventListener('toggle', event => { if (event.currentTarget.open) reconsult(); });
  window.addEventListener('pagehide', () => {
    clearConsulted();
    // A cached page can return with an uncertain request. Keep that exact attempt
    // in memory until access is checked again; unloading still loses this memory.
    requestEpoch++;lookupEpoch++;monthlySubject=null;monthlyContractId=null;suspendedFields=null;
    attendancePreparte?.clear();
    sheetEditor.clear();
    agileDraftRows = []; agileTemplate = null; clearAgileInput();
    invalidatePreparedDraft(); renderAgileRows();
  });
  window.addEventListener('beforeunload',event=>{if(pendingWrite || monthlyDecisions?.hasPending() || monthlyAnnul?.hasPending() || monthlyCorrection?.hasPending()){event.preventDefault();event.returnValue='';}});
  let gateSeen=false;
  function acceptDirectoryGate(detail) {
    directoryAllowed=new Set(detail?.tenantCapabilities||[]).has('workforce.employee.read');
    if(!directoryAllowed){monthlyPicker?.close();employeePicker?.close();byId('pickedLegajoName').textContent='';sheetEditor?.clearLookupLabels();}
    renderMonthlySubject();applyMonthlyLocks();
  }
  document.addEventListener('municontrol:capabilities-ready',event=>{
    const raw=event.detail?.tenantCapabilities;if(!raw)return;
    gateSeen=true;acceptDirectoryGate(event.detail);
    const caps=new Set(raw);
    // The first gate result is not a revocation of a bootstrap still in flight.
    // GRH preparation can legitimately omit nominal-read capability. Only a
    // previously established scope can lose authority and invalidate requests.
    if(bootstrapState?.principal && (!caps.has('payroll.novelty.read') || bootstrapState.principal.capabilities.some(cap=>!caps.has(cap)))) {
      clearConsulted();
      showMessage('info','El acceso cambió','Los datos consultados se retiraron. Actualizá la consulta para verificar tus permisos; el envío pendiente conserva su misma clave.');
    }
  });
  Promise.resolve(globalThis.MuniControlCapabilityGate?.ready).then(result=>{if(!gateSeen)acceptDirectoryGate(result);}).catch(()=>{});
  const current = new Date();
  byId('periodMonth').value = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}`;
  for (const radio of document.querySelectorAll('[name="sourceMode"]')) radio.addEventListener('change', updateMode);
  byId('entrySection').addEventListener('input', invalidatePreparedDraft);
  byId('entrySection').addEventListener('change', invalidatePreparedDraft);
  byId('payrollType').addEventListener('change', () => {
    if (byId('payrollType').value) handoffRequiresPayrollTypeSelection = false;
  });
  byId('preflightButton').addEventListener('click', preflight);
  byId('prepareButton').addEventListener('click', prepare);
  byId('bulkFile').addEventListener('change', handleFile);
  byId('agileAddButton').addEventListener('click', addAgileRow);
  byId('agileClearButton').addEventListener('click', clearAgileRows);
  byId('agileListAddButton').addEventListener('click', addAgileList);
  byId('agileListResetButton').addEventListener('click', () => {
    byId('agileLegajos').value = ''; invalidatePreparedDraft(); renderAgileList(); byId('agileLegajos').focus();
  });
  byId('agileSearch').addEventListener('input', renderAgileRows);
  byId('agileSearchReset').addEventListener('click', () => { byId('agileSearch').value = ''; renderAgileRows(); });
  byId('entrySection').addEventListener('input', renderAgileList);
  byId('entrySection').addEventListener('change', renderAgileList);
  byId('agileRows').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-agile-remove]');
    if (button) removeAgileRow(Number(button.dataset.agileRemove));
  });
  byId('refreshButton').addEventListener('click', refreshNoveltyWorkspace);
  const legacyDisclosures = new Set(['noveltyReferenceWorkspace', 'monthlyDecisions', 'monthlyAnnul', 'monthlyCorrection']
    .map(id => byId(id)?.closest('details')).filter(Boolean));
  for (const disclosure of legacyDisclosures) disclosure.addEventListener('toggle', keepPendingLegacyVisible);
  byId('logoutButton').addEventListener('click', logout);
  byId('closeDetail').addEventListener('click', () => {
    selectedBatchId = null;
    clearBatchDetail();
  });
  byId('manualAmountEnabled').addEventListener('change',syncAmountEntry);
  byId('forced').addEventListener('change',syncAmountEntry);
  syncAmountEntry();
  updateMode();
  const handoffRestored = !requestedMonthlyContract && !hasRequestedBatch && consumePayrollNoveltyHandoff();
  // The native daily workspace has its own access and full bootstrap. A legacy read must not block it.
  byId('pageContent').hidden=false;byId('loadingState').hidden=true;
  if (requestedMonthlyContract || hasRequestedBatch || handoffRestored) byId('noveltyReferenceWorkspace').open=true;
  // Shortcuts open a folded section (and the sections around it) and bring it into view.
  for (const jump of document.querySelectorAll('[data-novelty-jump]')) jump.addEventListener('click', () => {
    const target = byId(jump.dataset.noveltyJump); if (!target) return;
    for (let node = target; node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
    target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    target.querySelector('summary')?.focus({ preventScroll: true });
  });
  // Owner decision 2026-11-05: the own roster and batches load on open and again when the page becomes visible.
  const ownAutoRefresh=()=>{if(!pageWithdrawn()&&!ownBulkNovelties?.hasPending?.())ownBulkNovelties?.refresh();};
  ownAutoRefresh();document.addEventListener(PAGE_PRIVACY_EVENT,ownAutoRefresh);
  loadBootstrap({ quiet: true }).then(()=> {
    if (hasRequestedBatch) return openRequestedBatch();
    if (['#lotes','#monthlyDecisions'].includes(location.hash)) revealBatchList();
    if (requestedMonthlyContract && CONTRACT_UUID.test(requestedMonthlyContract)) return chooseMonthlySubject(requestedMonthlyContract);
    if (requestedMonthlyContract) showMessage('error','El enlace no identifica un vínculo válido','Volvé a abrir la ficha de la persona y usá Preparar novedad mensual.');
  });
}

initialize();
