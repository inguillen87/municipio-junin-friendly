// Códigos de la base (RAISE EXCEPTION) y de los adaptadores de fuentes (SalaryInputError y similares con .code) que la
// corrida no traducía y caían al genérico OWN_RUN_UNAVAILABLE. Cada familia dice qué pasó y dónde se resuelve.
// Sólo se leen códigos en mayúsculas del mensaje o de e.code: nunca datos de personas.
// 422: lo resuelve quien usa el sistema. 409: cambió una fuente desde su aprobación. 503: la base o el contrato fallaron.
const LIMIT = 'El conjunto supera la capacidad. No se recortaron registros.';
const NO_RUN = ' No se creó ningún cálculo.';
export const OWN_RUN_SOURCE_ERRORS = Object.freeze([
  // Políticas por convenio/período (emisión de renglones, totales oficiales, tarifas, cobertura, cantidades, ajustes).
  [/\bOWN_RUN_ROW_EMISSION_CAPTURE_SCOPE_INVALID\b|\bPOLICY_SUCCESSION_INVALID\b/, 'POLICY_REQUIRED', 422,
    'Las reglas aprobadas no tienen una política vigente para el convenio, el período y el tipo elegidos (por ejemplo, cuándo se omite del recibo una asignación 302 o 306). '
    + 'Se completa en Reglas de cálculo; en los convenios docentes, con el botón «Preparar docentes y aguinaldo» de Novedades. Otra persona aprueba la propuesta.' + NO_RUN],
  [/\bPOLICY_(?:ID_DUPLICATE|PREDECESSOR_[A-Z0-9_]+|SUCCESSION_[A-Z0-9_]+|VALIDITY_[A-Z0-9_]+|CANONICAL_INVALID|SCOPE_INVALID)\b/, 'POLICY_INVALID', 422,
    'Las políticas del programa aprobado se superponen o su sucesión no es válida para este período. Revisalas en Reglas de cálculo.' + NO_RUN],
  [/\bOWN_PROGRAM_ROW_EMISSION_[A-Z0-9_]+\b/, 'ROW_EMISSION_POLICY_INVALID', 422,
    'La política de emisión de renglones del programa no coincide con sus reglas, cantidades o totales para este convenio. Revisala en Reglas de cálculo.' + NO_RUN],
  [/\bOWN_PROGRAM_OFFICIAL_[A-Z0-9_]+\b/, 'OFFICIAL_POLICY_INVALID', 422,
    'La política de totales oficiales del programa no es válida para este convenio y tipo de liquidación. Revisala en Reglas de cálculo.' + NO_RUN],
  [/\bOWN_PROGRAM_(?:FAMILY_TARIFF_[A-Z0-9_]+)\b|\bOWN_TARIFF_[A-Z0-9_]+\b/, 'FAMILY_TARIFF_INVALID', 422,
    'La tarifa de asignaciones familiares del programa no se pudo aplicar a este convenio y período. Revisá la tarifa vigente y su política en Reglas de cálculo.' + NO_RUN],
  [/\bOWN_PROGRAM_SOURCE_COVERAGE_[A-Z0-9_]+\b/, 'SOURCE_COVERAGE_POLICY_INVALID', 422,
    'La cobertura de fuentes del programa no está completa para este convenio y período. Revisala en Reglas de cálculo.' + NO_RUN],
  [/\bCAPPED_[A-Z0-9_]+\b/, 'CAPPED_INVALID', 422,
    'Los descuentos con tope no se pudieron verificar con las reglas y las novedades del mes. Revisá la política de tope en Reglas de cálculo y las novedades de descuentos.' + NO_RUN],
  [/\bDECLARED_ADJUSTMENT_[A-Z0-9_]+\b/, 'DECLARED_ADJUSTMENT_INVALID', 422,
    'Una novedad de ajuste de otro mes no cumple la política de ajustes declarados (mes de origen, importe o revisión). Revisala en Novedades.' + NO_RUN],
  [/\bNATIVE_SALARY_(?:CYCLE|DEPENDENCY|DUPLICATE|OVERLAP|INPUT_INVALID)\b/, 'SALARY_CATALOG_INVALID', 422,
    'El maestro salarial aprobado tiene valores repetidos, superpuestos o con dependencias circulares para el período. Revisalo en Maestro salarial.' + NO_RUN],
  [/\bOWN_PROGRAM_[A-Z0-9_]+\b/, 'PROGRAM_INVALID', 422,
    'El programa aprobado no pasa la verificación de la base para este cálculo. Revisá sus reglas en Reglas de cálculo.' + NO_RUN],
  // Importes forzados mensuales (609/649) y novedades capturadas que ninguna regla consume.
  [/\bOWN_RUN_(?:MONTHLY_FORCED|FORCED)_(?:CAPTURE|SOURCE)_CHANGED\b/, 'SOURCE_IDENTITY_CHANGED', 409,
    'Cambió una novedad de importe forzado desde la captura. Calculá de nuevo para usar las novedades vigentes.'],
  [/\bOWN_RUN_(?:MONTHLY_FORCED|FORCED)_[A-Z0-9_]+\b/, 'FORCED_SOURCE_INVALID', 422,
    'Una novedad de importe forzado no cumple su política: falta el importe o la revisión, trae cantidad, no tiene regla que la use o se repite. Revisala en Novedades.' + NO_RUN],
  [/\bOWN_RUN_SOURCE_UNUSED\b/, 'SOURCE_UNUSED', 422,
    'Una novedad del período no la usa ninguna regla del convenio. Revisá el código de la novedad o la regla que debería tomarla.' + NO_RUN],
  [/\bOWN_RUN_(?:SALARY_NATIVE_(?:CAPTURE|INPUT)_INVALID|FAMILY_KIND_INVALID)\b|\bPAYROLL_FIXED_INVALID_PAYLOAD\b/, 'CONTRACT_INVALID', 503,
    'No se verificó completa una fuente del mes de los contratos elegidos. No se creó una captura parcial; consultá el mismo intento antes de iniciar otro.'],
  // Datos del mes que faltan.
  [/\bAGREEMENT_WORKING_TIME_SOURCE_REQUIRED\b/, 'AGREEMENT_SOURCE_REQUIRED', 422,
    'El convenio de algún contrato elegido no está en el catálogo de encuadres aprobado, o no hay catálogo aprobado. Revisalo en Catálogo de encuadres; sin él no se leen las horas mensuales del convenio.' + NO_RUN],
  [/\bMONTHLY_DAY_(?:DECLARATION_(?:APPROVAL|VALUE|FULL_MONTH)_REQUIRED|DATES_REQUIRED)\b/, 'MONTHLY_DAYS_REQUIRED', 422,
    'Faltan los días del mes aprobados de algún contrato elegido. Se cargan en «Docencia, vivienda y base de días» o en los días del mes, y los aprueba otra persona.' + NO_RUN],
  [/\bMONTHLY_DAY_(?:PARTIAL|TYPE)_UNSUPPORTED\b/, 'MONTHLY_DAYS_UNSUPPORTED', 422,
    'Los días del mes aprobados no admiten este tipo de liquidación o un período parcial. Revisá la declaración de días del contrato.' + NO_RUN],
  [/\bPARTICIPATION_(?:SOURCE|APPROVAL)_REQUIRED\b/, 'PARTICIPATION_REQUIRED', 422,
    'Algún contrato elegido entra o sale dentro del mes y falta su participación aprobada (o sus fechas verificadas). Se carga en «Participación del período».' + NO_RUN],
  [/\bPERIOD_CLASSIFICATION_(?:INCOMPLETE|NOT_FOUND|PARTIAL_PERIOD|CLASSIFICATION_UNKNOWN)\b/, 'CLASSIFICATION_REQUIRED', 422,
    'Falta el encuadre del período (convenio, categoría y repartición) de algún contrato elegido, o cambia dentro del mes. Revisalo en «Encuadre por período».' + NO_RUN],
  [/\b(?:SALARY_CONDITIONS|WORKING_TIME|SENIORITY|FAMILY_PAYROLL_FACTS|AGREEMENT_WORKING_TIME)_(?:[A-Z]+_)?REQUIRED\b/, 'FACT_REQUIRED', 422,
    'Falta un dato aprobado del mes (antigüedad, jornada, horas del convenio, condiciones o familia) para algún contrato elegido. Aparece en «Aprobar todo».' + NO_RUN],
  // Cambió una fuente desde su aprobación.
  [/\b(?:SENIORITY|WORKING_TIME|AGREEMENT_WORKING_TIME|SALARY_CONDITIONS|FAMILY_PAYROLL_FACTS|PARTICIPATION|PERIOD_CLASSIFICATION|MONTHLY_DAY(?:_DECLARATION)?|OWN_NOVELTY|NATIVE_SALARY)_(?:IDENTITY|SOURCE|PROGRAM|POPULATION|BASE)_CHANGED\b|\bOWN_RUN_FAMILY_ATTESTER_CHANGED\b/, 'SOURCE_IDENTITY_CHANGED', 409,
    'Cambió un contrato, su historial o el programa desde que se aprobaron sus datos del mes. Revisá y volvé a aprobar ese dato antes de calcular.'],
  [/\bNATIVE_EMPLOY(?:EE|MENT)_[A-Z0-9_]+_(?:NOT_FOUND|CHANGED|DATES_INVALID|CONTRACT_INVALID|WITHDRAWN|EMPLOYMENT_REQUIRED|INVALID)\b|\bNATIVE_EMPLOYEE_(?:BINDING_INVALID|READ_NOT_FOUND|READ_ORIGIN_INVALID)\b|\bPAYROLL_FIXED_(?:LEGAJO_NOT_FOUND|NOT_FOUND)\b/, 'SOURCE_IDENTITY_CHANGED', 409,
    'Cambió el legajo, su alta, su baja o una anulación de algún contrato elegido. Revisá su ciclo laboral en Legajos antes de calcular.'],
  [/\b(?:SENIORITY|WORKING_TIME|AGREEMENT_WORKING_TIME|SALARY_CONDITIONS|FAMILY_PAYROLL_FACTS|PARTICIPATION|PERIOD_CLASSIFICATION|OWN_NOVELTY|MONTHLY_DAY|OWN_RUN_FAMILY_MEMBER|NATIVE_EMPLOYMENT_CATALOG)_LIMIT\b|\bOWN_NOVELTY_LIMIT\b/, 'LIMIT', 422, LIMIT],
  // Novedades del período que no se pudieron leer completas.
  [/\bPAYROLL_NOVELTY_(?:NOT_EXPORTABLE|RELEASE_NOT_CERTIFIED|NATIVE_ONLY|CONTRACT_NOT_FOUND|EMPLOYMENT_REQUIRED)\b|\bPAYROLL_FIXED_(?:LEGACY_RECONCILIATION_REQUIRED|EMPLOYMENT_REQUIRED)\b/, 'NOVELTY_SOURCE_INVALID', 422,
    'Un lote de novedades del período no se pudo leer completo para los contratos elegidos. Revisalo en Novedades (lote aprobado, contrato vigente y fijas conciliadas).' + NO_RUN],
  [/\bPAYROLL_(?:NOVELTY|FIXED)_(?:AUTHORITY_REQUIRED|BINDING_REQUIRED)\b|\b(?:NATIVE_EMPLOY(?:EE|MENT)_[A-Z0-9_]*|SENIORITY|WORKING_TIME|AGREEMENT_WORKING_TIME|SALARY_CONDITIONS|FAMILY_PAYROLL_FACTS|PARTICIPATION|PERIOD_CLASSIFICATION)_FORBIDDEN\b/, 'FORBIDDEN', 403, 'Tu cuenta no permite esta operación sobre las corridas.'],
  // Contrato de captura incumplido: la base o la fuente devolvieron algo inesperado.
  [/\b(?:SENIORITY|WORKING_TIME|AGREEMENT_WORKING_TIME|SALARY_CONDITIONS|FAMILY_PAYROLL_FACTS|PARTICIPATION|PERIOD_CLASSIFICATION|MONTHLY_DAY(?:_DECLARATION)?|OWN_RUN_CONDITIONAL_SOURCE|OWN_NOVELTY|PAYROLL_NOVELTY|PAYROLL_FIXED|NATIVE_EMPLOYMENT_CATALOG|MIXED_ADOPTION_COHORT)_[A-Z0-9_]*(?:INVALID|IMMUTABLE)\b/, 'CONTRACT_INVALID', 503,
    'No se verificó completa una fuente del mes de los contratos elegidos. No se creó una captura parcial; consultá el mismo intento antes de iniciar otro.'],
]);
/** Devuelve [código, status, mensaje] para un error de fuente o de la base que la corrida conoce, o null. */
export function ownRunSourceError(e) {
  const text = String(e?.message ?? '') + ' ' + String(e?.code ?? '');
  for (const [pattern, code, status, message] of OWN_RUN_SOURCE_ERRORS) if (pattern.test(text)) return [code, status, message];
  return null;
}
