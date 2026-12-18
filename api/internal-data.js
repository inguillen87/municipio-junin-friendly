import { randomUUID } from 'node:crypto';
import { absenceWindowSql } from '../lib/absence-window-sql.js';
import { absenceWindowMode } from '../assets/absence-window-model.js';
import { internalAbsencePerson } from '../lib/internal-absence-person.js';
import { absenceRangeIntegrity, normalizeAbsenceDetailScope, absenceSearchPattern } from '../lib/absence-event-context.js';
import { payrollReadFailure, payrollReadDiagnostic } from '../lib/payroll-read-errors.js';
import { nativeEmployeeDetail } from '../lib/native-employee-directory.js';
import {readAdoptionHistory,AdoptionHistoryError} from '../lib/internal-employment-adoption-history.js';
import {adoptionUuid} from '../assets/employment-adoption-contract.js';
import {internalNativeRoster} from '../lib/internal-native-roster.js';
import {internalAdoptionReview} from '../lib/internal-employment-adoption-review.js';
import {AdoptionReviewError} from '../assets/employment-adoption-review-model.js';
import {employeeContext} from '../lib/internal-native-employees.js';
import {employmentLifecycleOperation} from '../lib/internal-employment-lifecycle.js';
import {NativeRosterError} from '../assets/native-roster-model.js';
import {nativeDirectorySql} from '../lib/native-directory-sql.js';
import {readNativeDirectorySnapshot,readNativeEmployee,NativeEmployeeReadError} from '../lib/internal-native-employee-read.js';
import { assertEmployeePickerRequest, employeePickerPayload, escapePickerLike } from '../lib/employee-picker-view.js';
import { internalBudgetPayroll } from '../lib/internal-budget-payroll.js';
import { internalPayrollDocumentBatch } from '../lib/internal-payroll-document-batch.js';
import { internalPayrollRoster } from '../lib/internal-payroll-roster.js';
import { internalPayrollEntityExport } from '../lib/internal-payroll-entity-export.js';
import { internalPayrollSourceReport } from '../lib/internal-payroll-source-report.js';
import { internalOwnGrhStatementLines } from '../lib/internal-own-grh-statement-lines.js';
import { employeePayrollDocuments } from '../lib/internal-payroll-documents.js';
import { employeePayrollDetail } from '../lib/internal-payroll-detail.js';
import { DEFAULT_WORKFORCE_STATUS, WORKFORCE_STATUSES, directorySourceBinding, operationalDirectorySql, operationalScopeSelectSql, operationalScopeFromRow, effectiveSourceSnapshot, assertEffectiveSourceSnapshot } from '../lib/workforce-operational-scope.js';
import { getInternalSql } from '../lib/internal-neon.js';
import { requireCompatibleInternalAccess } from '../lib/internal-access-gateway.js';
import { capabilitiesForInternalDataResource } from '../lib/internal-resource-access.js';
import { actionMutationSession, getActionCenterSql } from './internal-actions.js';
import payrollTypeContract from '../contracts/grh-payroll-type-map.v1.json' with { type: 'json' };
import {
  annualLeaveReference,
  getTitleViCatalog,
  reasonPolicyMapping,
} from '../assets/mendoza-title-vi.js';
import { JUNIN_BUDGET_2026 } from '../assets/junin-budget-2026.js';
import { busyRetrySql } from '../lib/busy-read-retry.js';

function send(res, status, payload) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(payload);
}

function queryValue(req, name, fallback = '') {
  const value = req.query?.[name];
  return Array.isArray(value) ? String(value[0] ?? fallback) : String(value ?? fallback);
}

function positiveInteger(value, fallback, maximum) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number) || number < 1) return fallback;
  return Math.min(number, maximum);
}

function budgetCents(value) {
  if (typeof value !== 'string') return null;
  const match = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const fraction = String(match[2] || '').padEnd(2, '0');
  return (BigInt(match[1]) * 100n) + BigInt(fraction || '0');
}

function budgetMoney(cents) {
  const integer = cents / 100n;
  const fraction = String(cents % 100n).padStart(2, '0');
  return `${integer}.${fraction}`;
}

function budgetText(value, maximum = 200) {
  const text = typeof value === 'string' ? value.trim() : '';
  return text && text.length <= maximum ? text : null;
}

function invalidBudgetSource() {
  return {
    status: 503,
    payload: {
      ok: false,
      code: 'BUDGET_SOURCE_INVALID',
      error: 'La fuente oficial del presupuesto aprobado no superó la validación de integridad.',
    },
  };
}

function budgetBreakdown(section, expectedTotal) {
  if (!section || !Array.isArray(section.items)) return null;
  const codes = new Set();
  let total = 0n;
  const data = [];
  for (const row of section.items) {
    const code = budgetText(row?.code, 32);
    const label = budgetText(row?.label, 160);
    const cents = budgetCents(row?.amount);
    if (!code || !label || cents === null || codes.has(code)) return null;
    codes.add(code);
    total += cents;
    const article = budgetText(row?.article, 20);
    data.push({ code, label, amount: budgetMoney(cents), ...(article ? { article } : {}) });
  }
  const listedTotal = budgetCents(section.listedTotal);
  return {
    data,
    total,
    listedTotal,
    reconciles: total === expectedTotal && listedTotal === total,
    sourceCoverage: budgetText(section.coverage, 120),
  };
}

function budgetExplicitAppropriations(source) {
  const definitions = [
    ['capitalAppropriations', source?.capitalAppropriations],
    ['capitalTransfers', source?.capitalTransfers],
    ['otherExplicitAppropriations', source?.otherExplicitAppropriations],
  ];
  const normalized = {};
  for (const [key, section] of definitions) {
    const expected = budgetCents(section?.listedTotal);
    if (expected === null) return null;
    const breakdown = budgetBreakdown(section, expected);
    if (!breakdown?.reconciles || !breakdown.sourceCoverage) return null;
    normalized[key] = {
      coverage: 'non_exhaustive_budget_classification',
      sourceCoverage: breakdown.sourceCoverage,
      listedTotal: budgetMoney(expected),
      items: breakdown.data,
    };
  }
  return normalized;
}

function budgetStaffingRows(rows) {
  if (!Array.isArray(rows)) return null;
  const codes = new Set();
  const allowedUnits = new Set(['position', 'teaching_hour', 'contracted_staff']);
  const normalized = [];
  for (const row of rows) {
    const code = budgetText(row?.code, 60);
    const label = budgetText(row?.label, 180);
    const unit = budgetText(row?.unit, 40);
    const article = budgetText(row?.article, 20);
    if (!code || !label || !allowedUnits.has(unit) || !article || codes.has(code)) return null;
    if (!Number.isSafeInteger(row?.quantity) || row.quantity < 0) return null;
    if (row.declaredTeachingHoursPerPosition !== undefined
      && (!Number.isSafeInteger(row.declaredTeachingHoursPerPosition)
        || row.declaredTeachingHoursPerPosition < 1)) return null;
    codes.add(code);
    normalized.push({
      code,
      label,
      quantity: row.quantity,
      unit,
      article,
      ...(row.declaredTeachingHoursPerPosition === undefined
        ? {}
        : { declaredTeachingHoursPerPosition: row.declaredTeachingHoursPerPosition }),
    });
  }
  return normalized;
}

function budgetStaffingEstablishment(section) {
  const departmentExecutive = budgetStaffingRows(section?.departmentExecutive);
  const deliberativeCouncil = budgetStaffingRows(section?.deliberativeCouncil);
  const coverage = budgetText(section?.coverage, 120);
  const reasonNotAdditive = budgetText(section?.reasonNotAdditive, 260);
  if (section?.additive !== false || !coverage || !reasonNotAdditive
    || !departmentExecutive || !deliberativeCouncil) return null;
  return {
    coverage,
    additive: false,
    reasonNotAdditive,
    departmentExecutive,
    deliberativeCouncil,
  };
}

/**
 * Publishes the official initial 2026 budget at annual aggregate grain.
 *
 * Money is parsed and reconciled in integer cents. The response intentionally
 * omits inferred percentages and keeps every execution-stage amount null until
 * an official execution source is loaded.
 */
export function budgetApproved(source = JUNIN_BUDGET_2026) {
  const sourceMeta = source?.source || {};
  const measurement = source?.measurement || {};
  const totals = source?.totals || {};
  const expenditures = budgetCents(totals.approvedExpenditures);
  const resources = budgetCents(totals.estimatedResources);
  const financing = budgetCents(totals.estimatedFinancing);
  const fiscalYear = Number(sourceMeta.fiscalYear);
  const documentDate = budgetText(sourceMeta.approvalDate, 10);
  const sourceUrl = budgetText(sourceMeta.url, 500);
  const sourceSha256 = budgetText(sourceMeta.file?.sha256, 64);
  const jurisdiction = budgetBreakdown(source?.expenseByJurisdiction, expenditures);
  const explicitAppropriations = budgetExplicitAppropriations(source);
  const staffingEstablishment = budgetStaffingEstablishment(source?.staffingEstablishment);

  const structurallyValid = expenditures !== null
    && resources !== null
    && financing !== null
    && fiscalYear === 2026
    && /^\d{4}-\d{2}-\d{2}$/.test(documentDate || '')
    && /^https:\/\//i.test(sourceUrl || '')
    && /^[a-f0-9]{64}$/i.test(sourceSha256 || '')
    && budgetText(sourceMeta.authority, 160)
    && budgetText(sourceMeta.normalizedInstrumentNumber, 40)
    && budgetText(sourceMeta.title, 240)
    && measurement.currency === 'ARS'
    && measurement.priceBasis === 'nominal'
    && measurement.grain === 'approved_budget_ordinance_visible_article'
    && measurement.status === 'approved_budget_only'
    && measurement.executionStatus === 'source_not_loaded'
    && measurement.modificationStatus === 'source_not_loaded'
    && sourceMeta.file?.annexSheetsPresent === false
    && jurisdiction?.sourceCoverage === 'complete_articles_4_and_5'
    && jurisdiction !== null
    && explicitAppropriations !== null
    && staffingEstablishment !== null;
  if (!structurallyValid) return invalidBudgetSource();

  const fundingTotal = resources + financing;
  if (fundingTotal !== expenditures || !jurisdiction.reconciles) return invalidBudgetSource();

  const approvedExpenditures = budgetMoney(expenditures);
  const estimatedResources = budgetMoney(resources);
  const estimatedFinancing = budgetMoney(financing);
  return {
    status: 200,
    payload: {
      ok: true,
      data: {
        fiscalYear,
        currency: { code: 'ARS', basis: 'nominal', unit: 'pesos' },
        source: {
          id: budgetText(sourceMeta.id, 120),
          name: budgetText(sourceMeta.authority, 160),
          title: budgetText(sourceMeta.title, 240),
          url: sourceUrl,
          legalInstrument: { type: 'Ordenanza', number: budgetText(sourceMeta.normalizedInstrumentNumber, 40) },
          approvedOn: documentDate,
          cutoff: documentDate,
          pageCount: Number.isSafeInteger(sourceMeta.file?.pageCount) ? sourceMeta.file.pageCount : null,
          sha256: sourceSha256.toLowerCase(),
          verifiedAt: budgetText(sourceMeta.verifiedAt, 40),
        },
        approved: {
          expenditures: approvedExpenditures,
          resources: estimatedResources,
          financing: estimatedFinancing,
          fundingTotal: budgetMoney(fundingTotal),
          breakdowns: {
            expenditures: jurisdiction.data,
            resources: [],
            financing: [],
          },
          breakdownCoverage: {
            expenditures: 'exhaustive',
            resources: 'not_available',
            financing: 'not_available',
          },
          explicitAppropriations,
          staffingEstablishment,
        },
        execution: {
          status: 'source_not_loaded',
          available: false,
          modifiedBudget: null,
          committed: null,
          accrued: null,
          paid: null,
          executionRate: null,
          variance: null,
        },
      },
      quality: {
        reconciliations: {
          resourcesPlusFinancingEqualsExpenditures: true,
          expenseJurisdictionsEqualExpenditures: true,
        },
        monetaryArithmetic: 'integer_cents',
        sourceDocumentSha256Available: true,
      },
      meta: {
        authority: budgetText(sourceMeta.authority, 160),
        grain: 'approved_initial_budget',
        sourceCutoff: documentDate,
        status: 'approved_budget_only',
        containsPersonalData: false,
        monetaryValuesRepresentation: 'decimal_string_2_places',
        methodology: 'Valores literales de la ordenanza oficial; reconciliación exacta en centavos enteros.',
        caveats: [
          'Montos nominales en pesos argentinos; no están ajustados por inflación.',
          'La fuente verificada publica presupuesto inicial aprobado, no ejecución presupuestaria.',
          'No se publican porcentajes, desvíos ni semáforos sin una fuente oficial de ejecución.',
          'El desglose por recursos y financiamiento no está incluido en las páginas verificadas del documento.',
        ],
      },
    },
  };
}

export async function summary(sql) {
  const [totals] = await sql.query(`
    /* The effective views reconstruct a sealed source from its immutable delta.
       Read each narrow projection once for the complete aggregate response;
       the handler still verifies the effective source before and after it. */
    WITH summary_source AS MATERIALIZED (
      SELECT id, source_name, source_sha256, source_cutoff, completed_at, status, table_counts, quality_flags
      FROM data_import_runs
      WHERE status = 'completed'
        AND id IN (SELECT legacy_import_run_id FROM grh_effective_source_batch_v1)
      ORDER BY completed_at DESC NULLS LAST, id DESC
      LIMIT 1
    ), summary_employees AS MATERIALIZED (
      SELECT company_id, legajo, activo, sector FROM grh_effective_employees_v1
    ), summary_absences AS MATERIALIZED (
      SELECT company_id, legajo, fecha FROM grh_effective_absences_v1
    ), summary_leaves AS MATERIALIZED (
      SELECT company_id, legajo, fecha_inicio FROM grh_effective_leaves_v1
    ), summary_catalog AS MATERIALIZED (
      SELECT catalog FROM grh_effective_catalog_rows_v1
    ), summary_sectors AS (
      SELECT COALESCE(NULLIF(btrim(sector), ''), 'Sin sector homologado') AS label,
             count(*)::int AS value
      FROM summary_employees
      GROUP BY COALESCE(NULLIF(btrim(sector), ''), 'Sin sector homologado')
    ), summary_absence_yearly AS (
      SELECT extract(year FROM fecha)::int AS year,
             count(*)::int AS events,
             count(DISTINCT (company_id, legajo))::int AS employees_affected
      FROM summary_absences
      WHERE fecha >= DATE '1990-01-01'
        AND fecha <= COALESCE((SELECT source_cutoff::date FROM summary_source), DATE '9999-12-31')
      GROUP BY extract(year FROM fecha)
    )
    SELECT
      (SELECT count(*)::int FROM summary_employees) AS historical_records,
      (SELECT count(*)::int FROM summary_employees WHERE activo) AS active,
      (SELECT count(*)::int FROM summary_employees WHERE NOT activo) AS inactive,
      (SELECT count(*)::int FROM summary_absences) AS absence_events,
      (SELECT count(*)::int FROM summary_leaves) AS leave_records,
      (SELECT count(*)::int FROM grh_effective_family_v1) AS family_records,
      (SELECT count(*)::int FROM summary_catalog WHERE catalog = 'sectors') AS sectors,
      (SELECT count(*)::int FROM summary_catalog WHERE catalog = 'categories') AS categories,
      (SELECT count(*)::int FROM summary_catalog WHERE catalog = 'unions') AS unions,
      (SELECT count(*)::int FROM summary_catalog WHERE catalog = 'agreements') AS agreements,
      (SELECT count(*)::int FROM summary_employees WHERE activo AND (sector IS NULL OR btrim(sector) = '')) AS active_without_sector,
      (SELECT count(*)::int FROM summary_absences a LEFT JOIN summary_employees e USING (company_id, legajo) WHERE e.legajo IS NULL) AS absence_orphans,
      (SELECT count(*)::int FROM summary_leaves l LEFT JOIN summary_employees e USING (company_id, legajo) WHERE e.legajo IS NULL) AS leave_orphans,
      (SELECT count(*)::int FROM summary_absences WHERE fecha < DATE '1990-01-01') AS suspicious_early_absences,
      (SELECT count(*)::int FROM summary_leaves WHERE fecha_inicio < DATE '1990-01-01') AS suspicious_early_leaves,
      (SELECT count(*)::int FROM summary_absences
        WHERE fecha > COALESCE((SELECT source_cutoff::date FROM summary_source), DATE '9999-12-31')) AS absences_after_source_cutoff,
      summary_source.id AS "__sourceId",
      summary_source.source_name AS "__sourceName",
      summary_source.source_sha256 AS "__sourceSha256",
      summary_source.source_cutoff AS "__sourceCutoff",
      summary_source.completed_at AS "__sourceCompletedAt",
      summary_source.status AS "__sourceStatus",
      summary_source.table_counts AS "__sourceTableCounts",
      summary_source.quality_flags AS "__sourceQualityFlags",
      (SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.value DESC, s.label), '[]'::jsonb)
        FROM summary_sectors s) AS "__sectors",
      (SELECT COALESCE(jsonb_agg(to_jsonb(y) ORDER BY y.year), '[]'::jsonb)
        FROM summary_absence_yearly y) AS "__absenceYearly"
    FROM (SELECT 1) summary_row
    LEFT JOIN summary_source ON true
  `);
  // Keep source dates and identifiers as typed driver values, outside JSON aggregates.
  const latestImport = totals.__sourceId == null ? null : {
    id: totals.__sourceId, source_name: totals.__sourceName, source_sha256: totals.__sourceSha256,
    source_cutoff: totals.__sourceCutoff, completed_at: totals.__sourceCompletedAt,
    status: totals.__sourceStatus, table_counts: totals.__sourceTableCounts, quality_flags: totals.__sourceQualityFlags
  };
  const sectors = totals.__sectors;
  const absenceYearly = totals.__absenceYearly;

  return {
    ok: true,
    source: latestImport ? {
      importId: latestImport.id,
      name: latestImport.source_name,
      sha256: latestImport.source_sha256,
      cutoff: latestImport.source_cutoff,
      importedAt: latestImport.completed_at,
      status: latestImport.status
    } : { status: 'not_imported' },
    workforce: {
      historicalRecords: totals.historical_records,
      active: totals.active,
      inactive: totals.inactive,
      sectors
    },
    absence: { totalEvents: totals.absence_events, yearly: absenceYearly },
    related: { leaveRecords: totals.leave_records, familyRecords: totals.family_records },
    catalogs: {
      sectors: totals.sectors,
      sectorOptions: sectors.map(({ label }) => label),
      categories: totals.categories,
      unions: totals.unions,
      agreements: totals.agreements
    },
    quality: {
      activeWithoutSector: totals.active_without_sector,
      absenceOrphans: totals.absence_orphans,
      leaveOrphans: totals.leave_orphans,
      suspiciousEarlyAbsences: totals.suspicious_early_absences,
      suspiciousEarlyLeaves: totals.suspicious_early_leaves,
      absencesAfterSourceCutoff: totals.absences_after_source_cutoff,
      flags: latestImport?.quality_flags || {},
      importedCounts: latestImport?.table_counts || {}
    }
  };
}

/**
 * Builds the aggregate structure contract used by estructura.html.
 *
 * The response deliberately stays at organizational/catalogue grain. It never
 * returns names, documents, contact details or individual employment rows.
 * "Organization" is the literal GRH employment.organizationName assignment;
 * it is not promoted to an inferred municipal reporting hierarchy.
 */
export async function structure(sql) {
  const [latestImport = null] = await sql.query(`
    SELECT id,
           source_name AS "sourceName",
           source_sha256 AS "sourceSha256",
           source_cutoff AS "sourceCutoff",
           completed_at AS "completedAt",
           status
    FROM data_import_runs
    WHERE status = 'completed'
      AND id IN (SELECT legacy_import_run_id FROM grh_effective_source_batch_v1)
    ORDER BY completed_at DESC NULLS LAST, id DESC
    LIMIT 1
  `);

  const [
    [coverage],
    organizations,
    sectors,
    roles,
    catalogSummary,
    organizationCatalog,
    sectorCatalog,
    jobRoleCatalog,
    [hierarchyStats]
  ] = await Promise.all([
    sql.query(`
      SELECT count(*)::int AS "historicalRecords",
             (count(*) FILTER (WHERE activo))::int AS "activeRecords",
             (count(*) FILTER (WHERE NOT activo))::int AS "inactiveRecords",
             (count(*) FILTER (
               WHERE NULLIF(btrim(source_payload #>> '{employment,organizationName}'), '') IS NOT NULL
             ))::int AS "withOrganization",
             (count(*) FILTER (WHERE NULLIF(btrim(sector), '') IS NOT NULL))::int AS "withSector",
             (count(*) FILTER (
               WHERE NULLIF(btrim(source_payload #>> '{employment,cargoName}'), '') IS NOT NULL
             ))::int AS "withRole",
             count(DISTINCT NULLIF(btrim(source_payload #>> '{employment,organizationName}'), ''))::int
               AS "organizationsObserved",
             count(DISTINCT NULLIF(btrim(sector), ''))::int AS "sectorsObserved",
             count(DISTINCT NULLIF(btrim(source_payload #>> '{employment,cargoName}'), ''))::int
               AS "rolesObserved"
      FROM grh_effective_employees_v1
    `),
    sql.query(`
      SELECT COALESCE(
               NULLIF(btrim(source_payload #>> '{employment,organizationName}'), ''),
               'Sin organización asignada'
             ) AS label,
             NULLIF(btrim(source_payload #>> '{employment,organizationName}'), '') IS NOT NULL AS assigned,
             COALESCE(
               array_agg(DISTINCT NULLIF(btrim(source_payload #>> '{employment,organizationId}'), ''))
                 FILTER (WHERE NULLIF(btrim(source_payload #>> '{employment,organizationId}'), '') IS NOT NULL),
               ARRAY[]::text[]
             ) AS "organizationIds",
             count(*)::int AS historical,
             (count(*) FILTER (WHERE activo))::int AS active,
             (count(*) FILTER (WHERE NOT activo))::int AS inactive,
             count(DISTINCT NULLIF(btrim(sector), ''))::int AS "sectorCount"
      FROM grh_effective_employees_v1
      GROUP BY 1, 2
      ORDER BY active DESC, historical DESC, label
    `),
    sql.query(`
      SELECT COALESCE(NULLIF(btrim(sector), ''), 'Sin sector asignado') AS label,
             NULLIF(btrim(sector), '') IS NOT NULL AS assigned,
             COALESCE(
               array_agg(DISTINCT NULLIF(btrim(sector_code), ''))
                 FILTER (WHERE NULLIF(btrim(sector_code), '') IS NOT NULL),
               ARRAY[]::text[]
             ) AS "sectorCodes",
             count(*)::int AS historical,
             (count(*) FILTER (WHERE activo))::int AS active,
             (count(*) FILTER (WHERE NOT activo))::int AS inactive,
             count(DISTINCT NULLIF(btrim(source_payload #>> '{employment,organizationName}'), ''))::int
               AS "organizationCount"
      FROM grh_effective_employees_v1
      GROUP BY 1, 2
      ORDER BY active DESC, historical DESC, label
    `),
    sql.query(`
      SELECT COALESCE(
               NULLIF(btrim(source_payload #>> '{employment,cargoName}'), ''),
               'Sin cargo asignado'
             ) AS label,
             NULLIF(btrim(source_payload #>> '{employment,cargoName}'), '') IS NOT NULL AS assigned,
             COALESCE(
               array_agg(DISTINCT NULLIF(btrim(source_payload #>> '{employment,cargoId}'), ''))
                 FILTER (WHERE NULLIF(btrim(source_payload #>> '{employment,cargoId}'), '') IS NOT NULL),
               ARRAY[]::text[]
             ) AS "roleIds",
             count(*)::int AS historical,
             (count(*) FILTER (WHERE activo))::int AS active,
             (count(*) FILTER (WHERE NOT activo))::int AS inactive
      FROM grh_effective_employees_v1
      GROUP BY 1, 2
      ORDER BY active DESC, historical DESC, label
    `),
    sql.query(`
      SELECT catalog,
             count(*)::int AS rows,
             (count(*) FILTER (WHERE NULLIF(btrim(source_payload->>'parentId'), '') IS NOT NULL))::int
               AS "parentLinks"
      FROM grh_effective_catalog_rows_v1
      WHERE catalog IN (
        'organizations', 'sectors', 'job_roles', 'categories',
        'agreements', 'employment_statuses'
      )
      GROUP BY catalog
      ORDER BY catalog
    `),
    sql.query(`
      SELECT source_payload #>> '{sourceKey,organizationId}' AS id,
             label,
             NULLIF(btrim(source_payload->>'code'), '') AS code,
             NULLIF(btrim(source_payload->>'abbreviation'), '') AS abbreviation,
             NULLIF(btrim(source_payload->>'parentId'), '') AS "parentId",
             NULLIF(btrim(source_payload->>'activeSourceValue'), '') AS "activeSourceValue"
      FROM grh_effective_catalog_rows_v1
      WHERE catalog = 'organizations'
      ORDER BY label NULLS LAST, id
    `),
    sql.query(`
      SELECT source_payload #>> '{sourceKey,companyCode}' AS "companyCode",
             source_payload #>> '{sourceKey,sectorCode}' AS "sectorCode",
             label,
             NULLIF(btrim(source_payload->>'abbreviation'), '') AS abbreviation,
             NULLIF(btrim(source_payload->>'budgetActivityId'), '') AS "budgetActivityId",
             NULLIF(btrim(source_payload->>'contracted'), '') AS contracted
      FROM grh_effective_catalog_rows_v1
      WHERE catalog = 'sectors'
      ORDER BY label NULLS LAST, "companyCode", "sectorCode"
    `),
    sql.query(`
      SELECT source_payload #>> '{sourceKey,cargoId}' AS id,
             label,
             NULLIF(btrim(source_payload->>'parentId'), '') AS "parentId",
             NULLIF(btrim(source_payload->>'reportsTo'), '') AS "reportsTo"
      FROM grh_effective_catalog_rows_v1
      WHERE catalog = 'job_roles'
      ORDER BY label NULLS LAST, id
    `),
    sql.query(`
      WITH organizations AS (
        SELECT source_payload #>> '{sourceKey,organizationId}' AS id,
               NULLIF(btrim(source_payload->>'parentId'), '') AS parent_id
        FROM grh_effective_catalog_rows_v1
        WHERE catalog = 'organizations'
      )
      SELECT count(*)::int AS "catalogRows",
             (count(*) FILTER (WHERE parent_id IS NULL))::int AS roots,
             (count(*) FILTER (WHERE parent_id IS NOT NULL))::int AS "parentLinks",
             (count(*) FILTER (
               WHERE parent_id IS NOT NULL
                 AND NOT EXISTS (SELECT 1 FROM organizations parent WHERE parent.id = organizations.parent_id)
             ))::int AS "unresolvedParentLinks"
      FROM organizations
    `)
  ]);

  const organizationParentLinks = Number(hierarchyStats?.parentLinks || 0);
  const catalogRows = Number(hierarchyStats?.catalogRows || 0);
  const hierarchyAvailable = organizationParentLinks > 0;

  return {
    ok: true,
    source: latestImport ? {
      importId: latestImport.id,
      name: latestImport.sourceName,
      sha256: latestImport.sourceSha256,
      cutoff: latestImport.sourceCutoff,
      importedAt: latestImport.completedAt,
      status: latestImport.status
    } : { status: 'not_imported' },
    definitions: {
      grain: 'Un registro por legajo y empresa cargado desde GRH.',
      active: 'Activo es un proxy de la fuente: fecha de egreso vacía.',
      organization: 'Nombre literal de employment.organizationName en el legajo GRH.',
      sector: 'Sector curado del legajo, conservando su código de origen.',
      role: 'Nombre literal de employment.cargoName; no se completa desde el catálogo si el legajo no lo informa.'
    },
    coverage: {
      historicalRecords: Number(coverage?.historicalRecords || 0),
      activeRecords: Number(coverage?.activeRecords || 0),
      inactiveRecords: Number(coverage?.inactiveRecords || 0),
      withOrganization: Number(coverage?.withOrganization || 0),
      withSector: Number(coverage?.withSector || 0),
      withRole: Number(coverage?.withRole || 0),
      organizationsObserved: Number(coverage?.organizationsObserved || 0),
      sectorsObserved: Number(coverage?.sectorsObserved || 0),
      rolesObserved: Number(coverage?.rolesObserved || 0)
    },
    hierarchy: {
      available: hierarchyAvailable,
      catalogRows,
      roots: Number(hierarchyStats?.roots || 0),
      parentLinks: organizationParentLinks,
      unresolvedParentLinks: Number(hierarchyStats?.unresolvedParentLinks || 0),
      reason: hierarchyAvailable
        ? 'La fuente contiene relaciones parentId; se exponen sin completar vínculos faltantes.'
        : 'El catálogo GRH de organizaciones no contiene relaciones parentId. No se infiere un organigrama.'
    },
    organizations,
    sectors,
    roles,
    catalogs: {
      summary: catalogSummary,
      organizations: organizationCatalog,
      sectors: sectorCatalog,
      jobRoles: jobRoleCatalog
    }
  };
}

const INTEGRATION_RELATIONS = Object.freeze({
  workforce: {
    name: 'vw_empleado_actual',
    requiredColumns: Object.freeze([
      'activo_administrativo',
      'activo_liquidable',
      'payroll_closure_status',
      'estado_control'
    ])
  },
  crosswalk: {
    name: 'vw_crosswalk_persona',
    requiredColumns: Object.freeze(['match_status'])
  },
  canonicalIdentity: { name: 'person_identity', requiredColumns: Object.freeze([]) },
  canonicalEmployment: { name: 'employment_contract', requiredColumns: Object.freeze([]) },
  sourceReferences: { name: 'source_xref', requiredColumns: Object.freeze([]) }
});

function relationState(columnsByRelation, definition) {
  const observedColumns = columnsByRelation.get(definition.name) || new Set();
  if (observedColumns.size === 0) {
    return {
      relation: definition.name,
      status: 'not_loaded',
      available: false,
      missingColumns: [...definition.requiredColumns],
      reason: `La relación ${definition.name} todavía no está cargada.`
    };
  }

  const missingColumns = definition.requiredColumns.filter((column) => !observedColumns.has(column));
  if (missingColumns.length > 0) {
    return {
      relation: definition.name,
      status: 'incompatible',
      available: false,
      missingColumns,
      reason: `La relación ${definition.name} existe, pero no cumple el contrato de columnas.`
    };
  }

  return {
    relation: definition.name,
    status: 'available',
    available: true,
    missingColumns: [],
    reason: null
  };
}

function metric(status, value, source, definition, reason = null) {
  return {
    status,
    value: status === 'available' ? Number(value || 0) : null,
    source,
    definition,
    reason
  };
}

/**
 * Read-only integration control for the future canonical/data-mart layer.
 *
 * GRH remains authoritative for employment. PERSONAS is only an auxiliary
 * identity/territory source. Missing future relations are reported as
 * not_loaded or incompatible; their values are never inferred or backfilled.
 */
export async function integrationQuality(sql) {
  const relationNames = Object.values(INTEGRATION_RELATIONS).map(({ name }) => name);
  const [[grh], [latestImport = null], relationColumns] = await Promise.all([
    sql.query(`
      SELECT (count(*) FILTER (WHERE activo))::int AS "administrativeActive",
             (count(DISTINCT person_id) FILTER (WHERE activo AND person_id IS NOT NULL))::int
               AS "administrativePeople"
      FROM grh_effective_employees_v1
    `),
    sql.query(`
      SELECT id,
             source_name AS "sourceName",
             source_sha256 AS "sourceSha256",
             source_cutoff AS "sourceCutoff",
             completed_at AS "completedAt",
             status
      FROM data_import_runs
      WHERE status = 'completed'
        AND id IN (SELECT legacy_import_run_id FROM grh_effective_source_batch_v1)
      ORDER BY completed_at DESC NULLS LAST, id DESC
      LIMIT 1
    `),
    sql.query(`
      SELECT table_name AS "relationName", column_name AS "columnName"
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])
      ORDER BY table_name, ordinal_position
    `, [relationNames])
  ]);

  const columnsByRelation = new Map();
  relationColumns.forEach(({ relationName, columnName }) => {
    if (!columnsByRelation.has(relationName)) columnsByRelation.set(relationName, new Set());
    columnsByRelation.get(relationName).add(columnName);
  });
  const relations = Object.fromEntries(
    Object.entries(INTEGRATION_RELATIONS).map(([key, definition]) => [key, relationState(columnsByRelation, definition)])
  );

  const administrativeActive = Number(grh?.administrativeActive || 0);
  const administrativePeople = Number(grh?.administrativePeople || 0);
  let liquidable = metric(
    relations.workforce.status,
    null,
    relations.workforce.relation,
    'Legajos incluidos en la última corrida operativa observada; no implica que esté cerrada.',
    relations.workforce.reason
  );
  let difference = metric(
    relations.workforce.status,
    null,
    'control derivado',
    'Activo administrativo menos activo liquidable.',
    relations.workforce.reason
  );
  let stateBreakdown = {
    status: relations.workforce.status,
    rows: [],
    total: null,
    reason: relations.workforce.reason
  };
  let workforceChecks = {
    viewAdministrativeMatchesGrh: null,
    stateBreakdownReconcilesDifference: null
  };
  let workforceClosureStatus = null;

  if (relations.workforce.available) {
    const [[control], stateRows] = await Promise.all([
      sql.query(`
        SELECT (count(*) FILTER (WHERE activo_administrativo IS TRUE))::int AS "viewAdministrative",
               (count(*) FILTER (WHERE activo_liquidable IS TRUE))::int AS liquidable,
               max(payroll_closure_status) FILTER (
                 WHERE activo_liquidable IS TRUE
               ) AS "closureStatus"
        FROM vw_empleado_actual
      `),
      sql.query(`
        SELECT COALESCE(NULLIF(btrim(estado_control), ''), 'sin_clasificar') AS state,
               count(*)::int AS records
        FROM vw_empleado_actual
        WHERE activo_administrativo IS TRUE
          AND activo_liquidable IS NOT TRUE
        GROUP BY 1
        ORDER BY records DESC, state
      `)
    ]);
    const liquidableValue = Number(control?.liquidable || 0);
    workforceClosureStatus = control?.closureStatus ?? null;
    const differenceValue = administrativeActive - liquidableValue;
    const breakdownTotal = stateRows.reduce((sum, row) => sum + Number(row.records || 0), 0);

    liquidable = metric(
      'available',
      liquidableValue,
      relations.workforce.relation,
      'Legajos incluidos en la última corrida operativa observada; no implica que esté cerrada.'
    );
    difference = metric(
      'available',
      differenceValue,
      'grh_employees + vw_empleado_actual',
      'Activo administrativo menos activo liquidable.'
    );
    stateBreakdown = {
      status: 'available',
      rows: stateRows.map((row) => ({ state: row.state, records: Number(row.records || 0) })),
      total: breakdownTotal,
      reason: null
    };
    workforceChecks = {
      viewAdministrativeMatchesGrh: Number(control?.viewAdministrative || 0) === administrativeActive,
      stateBreakdownReconcilesDifference: breakdownTotal === differenceValue
    };
  }

  let crosswalk = {
    status: relations.crosswalk.status,
    relation: relations.crosswalk.relation,
    matched: null,
    unmatched: null,
    ambiguous: null,
    total: null,
    coveragePct: null,
    reconciled: null,
    reason: relations.crosswalk.reason
  };
  if (relations.crosswalk.available) {
    const [counts] = await sql.query(`
      SELECT (count(*) FILTER (WHERE lower(match_status) = 'matched'))::int AS matched,
             (count(*) FILTER (WHERE lower(match_status) = 'unmatched'))::int AS unmatched,
             (count(*) FILTER (WHERE lower(match_status) = 'ambiguous'))::int AS ambiguous,
             count(*)::int AS total
      FROM vw_crosswalk_persona
    `);
    const matched = Number(counts?.matched || 0);
    const unmatched = Number(counts?.unmatched || 0);
    const ambiguous = Number(counts?.ambiguous || 0);
    const total = Number(counts?.total || 0);
    crosswalk = {
      status: 'available',
      relation: relations.crosswalk.relation,
      matched,
      unmatched,
      ambiguous,
      total,
      coveragePct: total > 0 ? Number(((matched / total) * 100).toFixed(1)) : 0,
      reconciled: matched + unmatched + ambiguous === total,
      reason: null
    };
  }

  const workforceReady = relations.workforce.available
    && workforceChecks.viewAdministrativeMatchesGrh === true
    && workforceChecks.stateBreakdownReconcilesDifference === true;
  const crosswalkReady = relations.crosswalk.available && crosswalk.reconciled === true;
  const hasFutureData = relations.workforce.available || relations.crosswalk.available;

  return {
    ok: true,
    status: workforceReady && crosswalkReady
      ? 'ready'
      : (hasFutureData ? 'needs_review' : 'partial'),
    source: latestImport ? {
      importId: latestImport.id,
      name: latestImport.sourceName,
      sha256: latestImport.sourceSha256,
      cutoff: latestImport.sourceCutoff,
      importedAt: latestImport.completedAt,
      status: latestImport.status
    } : { status: 'not_imported' },
    sourcePolicy: {
      laborCore: 'GRH',
      auxiliaryRegistry: 'PERSONAS',
      rule: 'El estado laboral surge del legajo. PERSONAS sólo enriquece identidad, domicilios y territorio.',
      forbiddenJoin: 'No unir GRH y PERSONAS por IDPERSONA; conservar siempre los identificadores originales.'
    },
    workforceControl: {
      status: workforceReady ? 'reconciled' : (relations.workforce.available ? 'needs_review' : 'partial'),
      administrative: metric(
        'available',
        administrativeActive,
        'grh_employees.activo',
        'Legajos GRH sin fecha de egreso; proxy administrativo pendiente de homologación.'
      ),
      administrativePeople,
      liquidable,
      difference,
      stateBreakdown,
      checks: workforceChecks,
      payrollClosureStatus: workforceClosureStatus
    },
    identityEnrichment: {
      role: 'quality_and_enrichment_only',
      crosswalk,
      rules: [
        'CUIL normalizado y con dígito verificador válido como primera evidencia.',
        'DNI sólo como respaldo y con evidencia adicional.',
        'Nombre normalizado y fecha de nacimiento para validar duplicados o ambigüedades.',
        'El crosswalk no modifica el estado laboral definido por GRH.'
      ]
    },
    relations,
    limitations: [
      'Activo administrativo es un proxy derivado de fecha de egreso vacía hasta la homologación de Personal.',
      'La inclusión y la brecha operativa sólo se publican cuando vw_empleado_actual expone también el estado de cierre.',
      'Una corrida abierta o preliquidación no se usa como cifra financiera ejecutiva.',
      'Las coincidencias con PERSONAS no crean, eliminan ni cambian legajos GRH.',
      'No se infieren valores para relaciones no cargadas o incompatibles.'
    ]
  };
}

const PAYROLL_CONTROL_RELATIONS = Object.freeze({
  payrollRuns: {
    name: 'grh_effective_payroll_run_v1',
    requiredColumns: ['payroll_date', 'closure_status', 'source_closed_flag']
  },
  monthlyFacts: {
    name: 'grh_effective_payroll_monthly_fact_v1',
    requiredColumns: ['payroll_run_id', 'net_payable', 'employer_contributions']
  },
  monthlyControl: {
    name: 'vw_liquidacion_mensual',
    requiredColumns: [
      'month', 'closure_status', 'liquidated_contracts', 'gross_payable',
      'employee_withholdings', 'net_payable', 'employer_contributions',
      'employer_cost_proxy', 'arithmetic_difference', 'rounding_tolerance',
      'arithmetic_reconciled', 'executive_publishable'
    ]
  },
  runControl: {
    name: 'vw_nomina_totales',
    requiredColumns: [
      'payroll_run_id', 'closure_status', 'arithmetic_reconciled', 'executive_publishable'
    ]
  }
});

function payrollMetricRow(row) {
  if (!row) return null;
  const numericFields = [
    'contracts', 'grossPayable', 'employeeWithholdings', 'netPayable',
    'employerContributions', 'employerCostProxy', 'arithmeticDifference',
    'roundingTolerance'
  ];
  const result = { ...row };
  numericFields.forEach((field) => {
    result[field] = row[field] === null || row[field] === undefined ? null : Number(row[field]);
  });
  result.arithmeticReconciled = row.arithmeticReconciled === true;
  result.executivePublishable = row.executivePublishable === true;
  return result;
}

/**
 * Executive payroll controls sourced only from canonical GRH runs.
 * Open/preliquidation runs remain visible for operations, but can never be
 * returned as publishable financial KPIs.
 */
export async function payrollControl(sql) {
  const definitions = Object.values(PAYROLL_CONTROL_RELATIONS);
  const relationColumns = await sql.query(`
    SELECT table_name AS "relationName", column_name AS "columnName"
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = ANY($1::text[])
    ORDER BY table_name, ordinal_position
  `, [definitions.map(({ name }) => name)]);
  const columnsByRelation = new Map();
  relationColumns.forEach(({ relationName, columnName }) => {
    if (!columnsByRelation.has(relationName)) columnsByRelation.set(relationName, new Set());
    columnsByRelation.get(relationName).add(columnName);
  });
  const relations = Object.fromEntries(
    Object.entries(PAYROLL_CONTROL_RELATIONS).map(([key, definition]) => [
      key,
      relationState(columnsByRelation, definition)
    ])
  );
  const unavailable = Object.values(relations).filter(({ available }) => !available);
  if (unavailable.length > 0) {
    return {
      ok: true,
      status: unavailable.some(({ status }) => status === 'incompatible')
        ? 'incompatible'
        : 'not_loaded',
      sourcePolicy: {
        authority: 'GRH',
        openRunRule: 'Una corrida abierta o sin marca de cierre nunca se publica como KPI financiero.',
        monetaryBasis: 'ARS nominal; sin IPC ni ajuste paritario.'
      },
      latestClosed: null,
      currentOpen: null,
      runs: [],
      quality: { ready: false, relations },
      limitations: unavailable.map(({ reason }) => reason)
    };
  }

  const [monthlyRows, runRows, [quality = {}], [source = null]] = await Promise.all([
    sql.query(`
      SELECT month,
             closure_status AS "closureStatus",
             liquidated_contracts AS contracts,
             gross_payable AS "grossPayable",
             employee_withholdings AS "employeeWithholdings",
             net_payable AS "netPayable",
             employer_contributions AS "employerContributions",
             employer_cost_proxy AS "employerCostProxy",
             arithmetic_difference AS "arithmeticDifference",
             rounding_tolerance AS "roundingTolerance",
             arithmetic_reconciled AS "arithmeticReconciled",
             executive_publishable AS "executivePublishable"
      FROM vw_liquidacion_mensual
      ORDER BY month DESC, closure_status
      LIMIT 36
    `),
    sql.query(`
      SELECT payroll_run_id AS "payrollRunId",
             payroll_date AS month,
             payroll_type AS "payrollType",
             closure_status AS "closureStatus",
             contracts,
             gross_payable AS "grossPayable",
             employee_withholdings AS "employeeWithholdings",
             net_payable AS "netPayable",
             employer_contributions AS "employerContributions",
             employer_cost_proxy AS "employerCostProxy",
             arithmetic_difference AS "arithmeticDifference",
             rounding_tolerance AS "roundingTolerance",
             arithmetic_reconciled AS "arithmeticReconciled",
             executive_publishable AS "executivePublishable"
      FROM vw_nomina_totales
      ORDER BY payroll_date DESC, payroll_type
      LIMIT 24
    `),
    sql.query(`
      SELECT count(*)::int AS "totalRuns",
             (count(*) FILTER (WHERE closure_status = 'closed'))::int AS "closedRuns",
             (count(*) FILTER (WHERE closure_status = 'open'))::int AS "openRuns",
             (count(*) FILTER (WHERE closure_status = 'unknown'))::int AS "unknownRuns",
             (count(*) FILTER (
               WHERE closure_status = 'closed' AND NOT executive_publishable
             ))::int AS "closedRunsBlocked",
             (count(*) FILTER (
               WHERE closure_status <> 'closed' AND executive_publishable
             ))::int AS "openRunsPublished"
      FROM vw_nomina_totales
    `),
    sql.query(`
      SELECT source_file_name AS "fileName",
             source_sha256 AS sha256,
             source_cutoff AS cutoff,
             recorded_at AS "recordedAt"
      FROM grh_effective_source_batch_v1
      WHERE source_system = 'GRH'
      ORDER BY source_cutoff DESC, recorded_at DESC
      LIMIT 1
    `)
  ]);

  const monthly = monthlyRows.map(payrollMetricRow);
  const latestClosed = monthly.find((row) => row.closureStatus === 'closed') || null;
  const currentOpen = monthly.find((row) => row.closureStatus === 'open') || null;
  const runs = runRows.map(payrollMetricRow);
  const openRunsPublished = Number(quality.openRunsPublished || 0);
  const ready = Boolean(latestClosed)
    && latestClosed.executivePublishable
    && Boolean(currentOpen)
    && !currentOpen.executivePublishable
    && openRunsPublished === 0;

  return {
    ok: true,
    status: ready ? 'ready' : 'needs_review',
    sourcePolicy: {
      authority: 'GRH',
      closeEvidence: 'histocal.CIER_31 = 1',
      arithmeticControl: '993 + 994 + 995 - 996 = 999, con tolerancia de un centavo por legajo.',
      employerCostProxy: '993 + 994 + 995 + 990; medida analítica, no devengado contable.',
      openRunRule: 'Una corrida abierta o sin marca de cierre nunca se publica como KPI financiero.',
      monetaryBasis: 'ARS nominal; sin IPC ni ajuste paritario.'
    },
    latestClosed,
    currentOpen,
    runs,
    quality: {
      ready,
      totalRuns: Number(quality.totalRuns || 0),
      closedRuns: Number(quality.closedRuns || 0),
      openRuns: Number(quality.openRuns || 0),
      unknownRuns: Number(quality.unknownRuns || 0),
      closedRunsBlocked: Number(quality.closedRunsBlocked || 0),
      openRunsPublished,
      relations
    },
    source,
    limitations: [
      'Los importes son nominales y no expresan variación real sin IPC, paritarias y composición de dotación.',
      'El costo empleador es un proxy analítico; Contaduría debe conciliarlo antes de tratarlo como gasto devengado.',
      'GRH no contiene el archivo bancario, extracto, asiento ni ejecución presupuestaria necesarios para conciliación financiera completa.',
      'El estado de cierre corresponde al corte publicado; los períodos abiertos sólo se muestran como control operativo.'
    ]
  };
}

const ABSENCE_MIN_DATE = '1990-01-01';
const ABSENCE_BUCKETS = new Set(['month', 'year', 'day']);
const ABSENCE_UNIT_SEMANTICS = 'Días declarados por GRH (DIAS_24); no equivalen a jornadas perdidas, duración ni tasa de ausentismo.';
const ABSENCE_SECTOR_SEMANTICS = 'Sector actual observado en el legajo al corte de importación; no reconstruye la asignación histórica al momento del evento.';

function validIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isoDate(value) {
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
  const text = String(value ?? '').slice(0, 10);
  return validIsoDate(text) ? text : null;
}

function previousYearDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  const candidate = `${String(year - 1).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return validIsoDate(candidate) ? candidate : null;
}

function absenceNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function absenceBoolean(value) {
  if (value === null || value === undefined) return null;
  return value === true || value === 'true' || value === 1 || value === '1';
}

function absenceSummaryRow(row = {}) {
  return {
    events: absenceNumber(row.events),
    affectedContracts: absenceNumber(row.affectedContracts),
    affectedPeople: absenceNumber(row.affectedPeople),
    sourceDeclaredDays: absenceNumber(row.sourceDeclaredDays)
  };
}

function absenceReasonFlags(row = {}) {
  return {
    isLeave: absenceBoolean(row.isLeave),
    affectsAttendanceBonus: absenceBoolean(row.affectsAttendanceBonus),
    generatesDiscountedDays: absenceBoolean(row.generatesDiscountedDays),
    calendarDays: absenceBoolean(row.calendarDays)
  };
}

function absenceFilter({ from, to, sector = '', reasonCode = '', contractId = '', search = '', legajo = '', companyId = '', rangeMode = 'starts' }) {
  const values = [from, to];
  const conditions = [absenceWindowSql('absence', rangeMode)];
  const parameter = (value) => {
    values.push(value);
    return `$${values.length}`;
  };
  if (sector) {
    conditions.push(`COALESCE(NULLIF(btrim(employee.sector), ''), 'Sin sector informado') = ${parameter(sector)}`);
  }
  if (reasonCode) conditions.push(`absence.motivo_code = ${parameter(reasonCode)}`);
  if (contractId) conditions.push(`contract.id = ${parameter(contractId)}::uuid`);
  // Legajo de origen exacto (empresa + legajo): igualdad, nunca coincidencia parcial.
  if (legajo) conditions.push(`absence.company_id::text = ${parameter(companyId)} AND absence.legajo = ${parameter(legajo)}`);
  if (search) { const p=parameter(absenceSearchPattern(search)); conditions.push(`(COALESCE(identity.full_name, employee.nombre, '') ILIKE ${p} OR absence.legajo ILIKE ${p})`); }
  return { where: conditions.join(' AND '), values };
}

function absenceFromSql(includeIdentity = false, { employee = true, reason = true } = {}) {
  return `
    FROM grh_effective_absences_v1 absence
    ${employee ? `LEFT JOIN grh_effective_employees_v1 employee
      ON employee.company_id = absence.company_id AND employee.legajo = absence.legajo` : ''}
    LEFT JOIN employment_contract contract
      ON contract.source_system = 'GRH'
     AND contract.legacy_company_id = absence.company_id
     AND contract.legacy_legajo = absence.legajo
    ${includeIdentity ? 'LEFT JOIN person_identity identity ON identity.id = contract.person_id' : ''}
    ${reason ? `LEFT JOIN grh_effective_catalog_rows_v1 reason
      ON reason.catalog = 'absence_reasons'
     AND reason.source_payload #>> '{sourceKey,reasonCode}' = absence.motivo_code` : ''}
  `;
}

async function absenceSourceContext(sql) {
  const [source = null] = await sql.query(`
    /* absence:source */
    SELECT id AS "importId", source_name AS name, source_sha256 AS sha256,
           source_cutoff AS "sourceCutoff", completed_at AS "importedAt", status
    FROM data_import_runs
    WHERE status = 'completed'
      AND id IN (SELECT legacy_import_run_id FROM grh_effective_source_batch_v1)
    ORDER BY completed_at DESC NULLS LAST, id DESC
    LIMIT 1
  `);
  const cutoff = isoDate(source?.sourceCutoff);
  if (!source || !cutoff || cutoff < ABSENCE_MIN_DATE) return null;
  return { ...source, cutoff };
}

function absenceRequest(req, source, { allowBucket = false } = {}) {
  const bucket = boundedQueryValue(req, 'bucket', 16).toLowerCase() || 'month';
  if (allowBucket && !ABSENCE_BUCKETS.has(bucket)) {
    return { error: { status: 400, payload: { ok: false, code: 'ABSENCE_BUCKET_INVALID', error: 'Agrupación de ausentismo inválida' } } };
  }
  const sourceYear = Number(source.cutoff.slice(0, 4));
  const defaultFrom = `${String(Math.max(1990, sourceYear)).padStart(4, '0')}-01-01`;
  const requestedFrom = boundedQueryValue(req, 'from', 10) || defaultFrom;
  const requestedTo = boundedQueryValue(req, 'to', 10) || source.cutoff;
  if (!validIsoDate(requestedFrom) || !validIsoDate(requestedTo)) {
    return { error: { status: 400, payload: { ok: false, code: 'ABSENCE_DATE_INVALID', error: 'Fecha de ausentismo inválida; usá YYYY-MM-DD' } } };
  }
  if (requestedFrom > requestedTo) {
    return { error: { status: 400, payload: { ok: false, code: 'ABSENCE_RANGE_INVALID', error: 'El inicio no puede ser posterior al fin' } } };
  }
  if (requestedTo < ABSENCE_MIN_DATE || requestedFrom > source.cutoff) {
    return {
      error: {
        status: 422,
        payload: {
          ok: false,
          code: 'ABSENCE_RANGE_OUTSIDE_SOURCE',
          error: `El período solicitado no intersecta la cobertura disponible (${ABSENCE_MIN_DATE} a ${source.cutoff}).`,
          range: {
            requested: { from: requestedFrom, to: requestedTo },
            available: { from: ABSENCE_MIN_DATE, to: source.cutoff }
          }
        }
      }
    };
  }
  const effectiveFrom = requestedFrom < ABSENCE_MIN_DATE
    ? ABSENCE_MIN_DATE
    : requestedFrom > source.cutoff ? source.cutoff : requestedFrom;
  const effectiveTo = requestedTo > source.cutoff
    ? source.cutoff
    : requestedTo < ABSENCE_MIN_DATE ? ABSENCE_MIN_DATE : requestedTo;
  const sector = boundedQueryValue(req, 'sector', 160);
  const reasonCode = boundedQueryValue(req, 'reasonCode', 64);
  return {
    bucket,
    sector,
    reasonCode,
    range: {
      requested: { from: requestedFrom, to: requestedTo },
      effective: { from: effectiveFrom, to: effectiveTo },
      clamped: { from: effectiveFrom !== requestedFrom, to: effectiveTo !== requestedTo }
    }
  };
}

async function queryAbsenceSummary(sql, filters, marker = 'summary') {
  const scope = absenceFilter(filters);
  const [row = {}] = await sql.query(`
    /* absence:${marker} */
    SELECT count(*)::int AS events,
           count(DISTINCT contract.id)::int AS "affectedContracts",
           count(DISTINCT (absence.company_id, absence.legajo))::int AS "affectedPeople",
           COALESCE(sum(absence.dias), 0)::numeric AS "sourceDeclaredDays"
    ${absenceFromSql(Boolean(filters.search), { employee: Boolean(filters.sector || filters.search), reason: false })}
    WHERE ${scope.where}
  `, scope.values);
  return absenceSummaryRow(row);
}

function percentChange(current, previous) {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function comparisonFor(range) {
  if (range.effective.from.slice(0, 4) !== range.effective.to.slice(0, 4)) return null;
  const from = previousYearDate(range.effective.from);
  const to = previousYearDate(range.effective.to);
  return from && to && from >= ABSENCE_MIN_DATE ? { from, to } : null;
}

export async function absenceAnalytics(sql, req) {
  const requestedBucket = boundedQueryValue(req, 'bucket', 16).toLowerCase() || 'month';
  if (!ABSENCE_BUCKETS.has(requestedBucket)) {
    return { status: 400, payload: { ok: false, code: 'ABSENCE_BUCKET_INVALID', error: 'Agrupación de ausentismo inválida' } };
  }
  const source = await absenceSourceContext(sql);
  if (!source) {
    return { status: 503, payload: { ok: false, code: 'ABSENCE_SOURCE_NOT_LOADED', error: 'La fuente de ausentismo no está disponible' } };
  }
  const request = absenceRequest(req, source, { allowBucket: true });
  if (request.error) return request.error;
  const { from, to } = request.range.effective;
  const filters = { from, to, sector: request.sector, reasonCode: request.reasonCode };
  const scope = absenceFilter(filters);
  const interval = request.bucket === 'month' ? '1 month - 1 day' : request.bucket === 'day' ? '0 days' : '1 year - 1 day';
  const priorRange = comparisonFor(request.range);
  const comparisonPromise = priorRange
    ? queryAbsenceSummary(sql, { ...priorRange, sector: request.sector, reasonCode: request.reasonCode }, 'comparison')
    : Promise.resolve(null);

  const [
    summary,
    seriesRows,
    reasonRows,
    sectorRows,
    [qualityRow = {}],
    previous
  ] = await Promise.all([
    queryAbsenceSummary(sql, filters, 'analytics-summary'),
    sql.query(`
      /* absence:series */
      SELECT to_char(date_trunc('${request.bucket}', absence.fecha), 'YYYY-MM-DD') AS period,
             count(*)::int AS events,
             count(DISTINCT contract.id)::int AS "affectedContracts",
             COALESCE(sum(absence.dias), 0)::numeric AS "sourceDeclaredDays",
             count(DISTINCT (absence.company_id, absence.legajo))::int AS "affectedPeople",
             (date_trunc('${request.bucket}', absence.fecha)::date < $1::date
               OR (date_trunc('${request.bucket}', absence.fecha) + interval '${interval}')::date > $2::date) AS partial
      ${absenceFromSql(false, { employee: Boolean(filters.sector), reason: false })}
      WHERE ${scope.where}
      GROUP BY 1, 6 ORDER BY 1
    `, scope.values),
    sql.query(`
      /* absence:reasons */
      SELECT absence.motivo_code AS code,
             COALESCE(NULLIF(btrim(reason.label), ''), 'Sin motivo homologado') AS label,
             (reason.source_payload ->> 'isLeave')::boolean AS "isLeave",
             (reason.source_payload ->> 'affectsAttendanceBonus')::boolean AS "affectsAttendanceBonus",
             (reason.source_payload ->> 'generatesDiscountedDays')::boolean AS "generatesDiscountedDays",
             (reason.source_payload ->> 'calendarDays')::boolean AS "calendarDays",
             count(*)::int AS events,
             count(DISTINCT contract.id)::int AS "affectedContracts",
             COALESCE(sum(absence.dias), 0)::numeric AS "sourceDeclaredDays"
      ${absenceFromSql(false, { employee: Boolean(filters.sector) })}
      WHERE ${scope.where}
      GROUP BY 1, 2, 3, 4, 5, 6 ORDER BY events DESC, label
    `, scope.values),
    sql.query(`
      /* absence:sectors */
      SELECT COALESCE(NULLIF(btrim(employee.sector), ''), 'Sin sector informado') AS label,
             count(*)::int AS events,
             count(DISTINCT contract.id)::int AS "affectedContracts",
             COALESCE(sum(absence.dias), 0)::numeric AS "sourceDeclaredDays"
      ${absenceFromSql(false, { reason: false })}
      WHERE ${scope.where}
      GROUP BY 1 ORDER BY events DESC, label
    `, scope.values),
    sql.query(`
      /* absence:facets-quality-once */
      WITH raw AS MATERIALIZED (
        SELECT absence.company_id, absence.legajo, absence.fecha, absence.fecha_hasta,
               absence.dias, absence.motivo_code, contract.id AS linked_contract
        ${absenceFromSql(false, { employee: false, reason: false })}
      ), within_coverage AS MATERIALIZED (
        SELECT company_id, legajo, motivo_code FROM raw WHERE fecha BETWEEN $1::date AND $2::date
      ), reason_dim AS MATERIALIZED (
        SELECT source_payload #>> '{sourceKey,reasonCode}' AS code, label
        FROM grh_effective_catalog_rows_v1 WHERE catalog='absence_reasons'
      ), employee_dim AS MATERIALIZED (
        SELECT company_id,legajo,sector FROM grh_effective_employees_v1
      ), codes AS (
        SELECT DISTINCT motivo_code FROM within_coverage
      ), people AS (
        SELECT DISTINCT company_id, legajo FROM within_coverage
      ), reason_options AS (
        SELECT codes.motivo_code AS code, COALESCE(NULLIF(btrim(reason.label), ''), 'Sin motivo homologado') AS label
        FROM codes LEFT JOIN reason_dim reason ON reason.code=codes.motivo_code
        ORDER BY label
      ), sector_options AS (
        SELECT DISTINCT COALESCE(NULLIF(btrim(employee.sector), ''), 'Sin sector informado') AS value
        FROM people LEFT JOIN employee_dim employee
          ON employee.company_id=people.company_id AND employee.legajo=people.legajo
        ORDER BY value
      )
      SELECT count(*)::int AS "sourceRows",
             count(*) FILTER (WHERE fecha < $1::date)::int AS "excludedBeforeMinimum",
             count(*) FILTER (WHERE fecha > $2::date)::int AS "excludedAfterCutoff",
             count(*) FILTER (WHERE fecha BETWEEN $1::date AND $2::date AND (motivo_code IS NULL OR btrim(motivo_code)=''))::int AS "missingReasonCode",
             count(*) FILTER (WHERE fecha BETWEEN $1::date AND $2::date AND fecha_hasta < fecha)::int AS "invertedDateRanges",
             count(*) FILTER (WHERE fecha BETWEEN $1::date AND $2::date AND dias IS NULL)::int AS "missingSourceDeclaredDays",
             count(*) FILTER (WHERE fecha BETWEEN $1::date AND $2::date AND linked_contract IS NULL)::int AS "unlinkedEvents",
             coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.label) FROM reason_options f),'[]'::jsonb) AS "reasonOptions",
             coalesce((SELECT jsonb_agg(to_jsonb(f) ORDER BY f.value) FROM sector_options f),'[]'::jsonb) AS "sectorOptions"
      FROM raw
    `, [ABSENCE_MIN_DATE, source.cutoff]),
    comparisonPromise
  ]);

  const facetReasonRows = qualityRow.reasonOptions;
  const facetSectorRows = qualityRow.sectorOptions;
  const comparison = previous ? {
    available: true,
    basis: 'previous_year_same_calendar_window',
    current: { range: request.range.effective, ...summary },
    previous: { range: priorRange, ...previous },
    changePercent: {
      events: percentChange(summary.events, previous.events),
      affectedContracts: percentChange(summary.affectedContracts, previous.affectedContracts),
      affectedPeople: percentChange(summary.affectedPeople, previous.affectedPeople),
      sourceDeclaredDays: percentChange(summary.sourceDeclaredDays, previous.sourceDeclaredDays)
    }
  } : {
    available: false,
    basis: 'previous_year_same_calendar_window',
    reason: 'La comparación exige un rango efectivo dentro de un mismo año calendario.'
  };

  return {
    status: 200,
    payload: {
      ok: true,
      data: {
        summary,
        series: seriesRows.map((row) => ({ ...absenceSummaryRow(row), period: isoDate(row.period), partial: row.partial === true })),
        reasons: reasonRows.map((row) => ({
          code: row.code ?? null,
          label: row.label,
          ...absenceSummaryRow(row),
          flags: absenceReasonFlags(row)
        })),
        sectors: sectorRows.map((row) => ({ label: row.label, ...absenceSummaryRow(row) })),
        comparison
      },
      facets: {
        minDate: ABSENCE_MIN_DATE,
        maxDate: source.cutoff,
        reasons: facetReasonRows.map((row) => ({ code: row.code ?? null, label: row.label })),
        sectors: facetSectorRows.map((row) => ({ value: row.value, label: row.value }))
      },
      range: request.range,
      quality: {
        scope: 'complete_import_snapshot',
        sourceCutoff: source.cutoff,
        sourceRows: absenceNumber(qualityRow.sourceRows),
        excludedBeforeMinimum: absenceNumber(qualityRow.excludedBeforeMinimum),
        excludedAfterCutoff: absenceNumber(qualityRow.excludedAfterCutoff),
        missingReasonCode: absenceNumber(qualityRow.missingReasonCode),
        invertedDateRanges: absenceNumber(qualityRow.invertedDateRanges),
        missingSourceDeclaredDays: absenceNumber(qualityRow.missingSourceDeclaredDays),
        unlinkedEvents: absenceNumber(qualityRow.unlinkedEvents),
        unitSemantics: ABSENCE_UNIT_SEMANTICS,
        sectorSemantics: ABSENCE_SECTOR_SEMANTICS
      },
      meta: {
        authority: 'GRH',
        grain: 'absence_event',
        bucket: request.bucket,
        filters: { sector: request.sector || null, reasonCode: request.reasonCode || null },
        ratesAvailable: false,
        comparisonPolicy: 'same_calendar_window_previous_year_only',
        sectorSemantics: ABSENCE_SECTOR_SEMANTICS,
        source: {
          importId: source.importId,
          name: source.name,
          sha256: source.sha256,
          cutoff: source.cutoff,
          importedAt: source.importedAt,
          status: source.status
        }
      }
    }
  };
}

// Ranking descriptivo de personas con más eventos (o más días declarados) dentro del mismo alcance de filtros.
// Agrupa por legajo de origen (no por contrato vinculado) para no perder eventos sin vínculo laboral homologado.
const ABSENCE_PEOPLE_ORDER = new Set(['events', 'days']);
export async function absencePeople(sql, req) {
  const order = boundedQueryValue(req, 'order', 8).toLowerCase() || 'events';
  if (!ABSENCE_PEOPLE_ORDER.has(order)) {
    return { status: 400, payload: { ok: false, code: 'ABSENCE_PEOPLE_ORDER_INVALID', error: 'Orden del ranking inválido' } };
  }
  const source = await absenceSourceContext(sql);
  if (!source) {
    return { status: 503, payload: { ok: false, code: 'ABSENCE_SOURCE_NOT_LOADED', error: 'La fuente de ausentismo no está disponible' } };
  }
  const request = absenceRequest(req, source);
  if (request.error) return request.error;
  const limit = positiveInteger(queryValue(req, 'limit', '10'), 10, 50);
  const filters = { from: request.range.effective.from, to: request.range.effective.to, sector: request.sector, reasonCode: request.reasonCode };
  const scope = absenceFilter(filters);
  const values = [...scope.values, limit];
  const orderSql = order === 'days' ? '"sourceDeclaredDays" DESC, events DESC' : 'events DESC, "sourceDeclaredDays" DESC';
  const rows = await sql.query(`
    /* absence:people */
    SELECT absence.company_id AS "companyId", absence.legajo,
           (array_agg(contract.id::text ORDER BY contract.id) FILTER (WHERE contract.id IS NOT NULL))[1] AS "contractId",
           max(COALESCE(identity.full_name, employee.nombre)) AS name,
           COALESCE(NULLIF(btrim(max(employee.sector)), ''), 'Sin sector informado') AS sector,
           count(*)::int AS events,
           COALESCE(sum(absence.dias), 0)::numeric AS "sourceDeclaredDays",
           count(absence.dias)::int AS "reportedDaysEvents",
           count(DISTINCT absence.motivo_code)::int AS "distinctReasons",
           mode() WITHIN GROUP (ORDER BY COALESCE(NULLIF(btrim(reason.label), ''), 'Sin motivo homologado')) AS "topReason",
           max(absence.fecha) AS "lastEventDate"
    ${absenceFromSql(true)}
    WHERE ${scope.where}
    GROUP BY absence.company_id, absence.legajo
    ORDER BY ${orderSql}, absence.legajo
    LIMIT $${values.length}
  `, values);
  return {
    status: 200,
    payload: {
      ok: true,
      data: rows.map((row) => ({
        contractId: row.contractId ?? null,
        companyId: row.companyId ?? null,
        legajo: row.legajo ?? null,
        name: row.name ?? null,
        sector: row.sector,
        events: absenceNumber(row.events),
        sourceDeclaredDays: absenceNumber(row.sourceDeclaredDays),
        reportedDaysEvents: absenceNumber(row.reportedDaysEvents),
        distinctReasons: absenceNumber(row.distinctReasons),
        topReason: row.topReason ?? null,
        lastEventDate: isoDate(row.lastEventDate)
      })),
      order,
      limit,
      range: request.range,
      quality: { sourceCutoff: source.cutoff, unitSemantics: ABSENCE_UNIT_SEMANTICS, sectorSemantics: ABSENCE_SECTOR_SEMANTICS },
      meta: {
        authority: 'GRH',
        grain: 'absence_person_ranking',
        filters: { sector: request.sector || null, reasonCode: request.reasonCode || null },
        containsPersonalIdentifiers: true,
        externalSharingAllowed: false,
        interpretation: 'Ranking descriptivo de registros administrativos; no evalúa desempeño ni justifica ausencias.'
      }
    }
  };
}

export async function absenceEvents(sql, req, { rangeMode = 'starts', sourceBinding = null } = {}) {
  absenceWindowMode(rangeMode);
  let detailScope;
  try { detailScope=normalizeAbsenceDetailScope({contractId:queryValue(req,'contractId',''),search:queryValue(req,'search',''),legajo:queryValue(req,'legajo',''),companyId:queryValue(req,'companyId','')}); }
  catch { return {status:400,payload:{ok:false,code:'ABSENCE_DETAIL_FILTER_INVALID',error:'Filtro de detalle inválido'}}; }
  // The source view may contain several companies. A browser-supplied company
  // never expands the certified binding obtained by the authenticated route.
  if (detailScope.legajo && (!Number.isSafeInteger(sourceBinding?.companyId)
      || sourceBinding.companyId < 1 || detailScope.companyId !== String(sourceBinding.companyId))) {
    return { status: 403, payload: { ok: false, code: 'ABSENCE_DETAIL_SCOPE_FORBIDDEN', error: 'El ámbito del historial no está autorizado para esta fuente municipal.' } };
  }
  const source = await absenceSourceContext(sql);
  if (!source) {
    return { status: 503, payload: { ok: false, code: 'ABSENCE_SOURCE_NOT_LOADED', error: 'La fuente de ausentismo no está disponible' } };
  }
  const request = absenceRequest(req, source);
  if (request.error) return request.error;
  const page = positiveInteger(queryValue(req, 'page', '1'), 1, 100000);
  const limit = positiveInteger(queryValue(req, 'limit', '25'), 25, 50);
  const filters = {
    from: request.range.effective.from,
    to: request.range.effective.to,
    sector: request.sector,
    reasonCode: request.reasonCode,
    ...detailScope, rangeMode
  };
  const scope = absenceFilter(filters);
  const dataValues = [...scope.values, limit, (page - 1) * limit];
  const [summary, rows] = await Promise.all([
    queryAbsenceSummary(sql, filters, 'events-summary'),
    sql.query(`
      /* absence:events */
      SELECT contract.id AS "contractId", absence.company_id AS "companyId",
             absence.legajo,
             COALESCE(identity.full_name, employee.nombre) AS name,
             COALESCE(NULLIF(btrim(employee.sector), ''), 'Sin sector informado') AS sector,
             absence.fecha AS "eventDate", absence.fecha_hasta AS "untilDate",
             absence.motivo_code AS "reasonCode",
             COALESCE(NULLIF(btrim(reason.label), ''), 'Sin motivo homologado') AS reason,
             absence.dias AS "sourceDeclaredDays", absence.cantidad AS "sourceQuantity",
             (reason.source_payload ->> 'isLeave')::boolean AS "isLeave",
             (reason.source_payload ->> 'affectsAttendanceBonus')::boolean AS "affectsAttendanceBonus",
             (reason.source_payload ->> 'generatesDiscountedDays')::boolean AS "generatesDiscountedDays",
             (reason.source_payload ->> 'calendarDays')::boolean AS "calendarDays"
      ${absenceFromSql(true)}
      WHERE ${scope.where}
      ORDER BY absence.fecha DESC, absence.company_id, absence.legajo
      LIMIT $${dataValues.length - 1} OFFSET $${dataValues.length}
    `, dataValues)
  ]);
  return {
    status: 200,
    payload: {
      ok: true,
      data: rows.map((row) => ({
        contractId: row.contractId ?? null,
        companyId: row.companyId ?? null,
        legajo: row.legajo ?? null,
        name: row.name ?? null,
        sector: row.sector,
        eventDate: isoDate(row.eventDate),
        untilDate: row.untilDate ? isoDate(row.untilDate) : null,
        reasonCode: row.reasonCode ?? null,
        reason: row.reason,
        sourceDeclaredDays: row.sourceDeclaredDays === null ? null : absenceNumber(row.sourceDeclaredDays),
        sourceQuantity: row.sourceQuantity === null ? null : absenceNumber(row.sourceQuantity),
        flags: absenceReasonFlags(row),
        rangeIntegrity: absenceRangeIntegrity(isoDate(row.eventDate), row.untilDate ? isoDate(row.untilDate) : null)
      })),
      pagination: {
        page,
        limit,
        total: summary.events,
        pages: Math.max(1, Math.ceil(summary.events / limit))
      },
      range: request.range,
      quality: {
        sourceCutoff: source.cutoff,
        unitSemantics: ABSENCE_UNIT_SEMANTICS,
        sectorSemantics: ABSENCE_SECTOR_SEMANTICS
      },
      meta: {
        authority: 'GRH',
        grain: 'absence_event',
        sectorSemantics: ABSENCE_SECTOR_SEMANTICS,
        filters: {
          sector: request.sector || null,
          reasonCode: request.reasonCode || null
        },
        detailScope: detailScope.legajo ? 'exact_source_legajo' : detailScope.contractId ? 'contract' : detailScope.search ? 'search' : 'all',
        containsPersonalIdentifiers: true,
        externalSharingAllowed: false,
        excludedFields: [
          'dni', 'cuil', 'telefono', 'email', 'domicilio', 'comentario', 'rawFields'
        ]
      }
    }
  };
}

const QUALITY_SOURCES = new Set(['all', 'GRH', 'PERSONAS']);
const QUALITY_SEVERITIES = new Set(['all', 'info', 'warning', 'error', 'critical']);
const QUALITY_ENTITIES = new Set([
  'all', 'persona', 'legajo', 'artifact:calculo', 'artifact:histocal',
  'artifact:legamov', 'calculo_monthly'
]);
const QUALITY_CODES = new Set([
  'all', 'CUIL_INVALID', 'CUIL_MISSING', 'DATE_ORDER_INVALID',
  'DATE_OUT_OF_RANGE', 'SOURCE_MONTH_MISMATCH', 'SOURCE_PERIOD_MISMATCH'
]);
const QUALITY_RESOLUTIONS = new Set(['all', 'open', 'accepted', 'corrected', 'rejected']);

function qualityNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function qualityTimestamp(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

function qualityFilterError(field, allowed) {
  return {
    status: 400,
    payload: {
      ok: false,
      code: `QUALITY_${field.toUpperCase()}_INVALID`,
      error: `Filtro ${field} no permitido`,
      field,
      allowed: [...allowed]
    }
  };
}

function qualityIssueRequest(req) {
  const normalized = {
    source: boundedQueryValue(req, 'source', 32).toUpperCase() || 'all',
    severity: boundedQueryValue(req, 'severity', 16).toLowerCase() || 'all',
    entity: boundedQueryValue(req, 'entity', 128).toLowerCase() || 'all',
    code: boundedQueryValue(req, 'code', 64).toUpperCase() || 'all',
    resolution: boundedQueryValue(req, 'resolution', 24).toLowerCase() || 'all'
  };
  if (normalized.source === 'ALL') normalized.source = 'all';
  if (normalized.code === 'ALL') normalized.code = 'all';

  const definitions = [
    ['source', QUALITY_SOURCES],
    ['severity', QUALITY_SEVERITIES],
    ['entity', QUALITY_ENTITIES],
    ['code', QUALITY_CODES],
    ['resolution', QUALITY_RESOLUTIONS]
  ];
  for (const [field, allowed] of definitions) {
    if (!allowed.has(normalized[field])) return { error: qualityFilterError(field, allowed) };
  }
  return normalized;
}

function qualityIssueScope(filters) {
  const clauses = [];
  const values = [];
  const columns = {
    source: 'issue.source_system',
    severity: 'issue.severity',
    entity: 'issue.source_entity',
    code: 'issue.issue_code',
    resolution: 'issue.resolution_status'
  };
  for (const [field, column] of Object.entries(columns)) {
    if (filters[field] === 'all') continue;
    values.push(filters[field]);
    clauses.push(`${column} = $${values.length}`);
  }
  return { where: clauses.length ? clauses.join(' AND ') : 'true', values };
}

/**
 * Aggregate, non-nominal view of materialized canonical quality controls.
 * Counts are descriptive registered issues; they are intentionally not a
 * quality score and the PERSONAS crosswalk is reported as a separate process.
 */
export async function qualityOverview(sql) {
  const [
    [summaryRow = {}],
    codeRows,
    entityRows,
    sourceRows,
    [crosswalkRow = {}]
  ] = await Promise.all([
    sql.query(`
      /* quality:overview-summary */
      SELECT count(*)::int AS total,
             (count(*) FILTER (WHERE issue.resolution_status = 'open'))::int AS open,
             (count(*) FILTER (WHERE issue.resolution_status = 'accepted'))::int AS accepted,
             (count(*) FILTER (WHERE issue.resolution_status = 'corrected'))::int AS corrected,
             (count(*) FILTER (WHERE issue.resolution_status = 'rejected'))::int AS rejected,
             (count(*) FILTER (WHERE issue.severity = 'info'))::int AS info,
             (count(*) FILTER (WHERE issue.severity = 'warning'))::int AS warning,
             (count(*) FILTER (WHERE issue.severity = 'error'))::int AS error,
             (count(*) FILTER (WHERE issue.severity = 'critical'))::int AS critical,
             count(DISTINCT issue_code)::int AS "distinctCodes",
             count(DISTINCT (issue.source_system, issue.source_entity))::int AS "distinctEntities",
             (count(*) FILTER (WHERE issue.issue_code IN (
               'SOURCE_MONTH_MISMATCH', 'SOURCE_PERIOD_MISMATCH'
             )))::int AS "payrollCoherence",
             (count(*) FILTER (WHERE issue.resolution_status = 'open' AND issue.issue_code IN (
               'SOURCE_MONTH_MISMATCH', 'SOURCE_PERIOD_MISMATCH'
             )))::int AS "payrollCoherenceOpen",
             (count(*) FILTER (WHERE issue.issue_code IN (
               'CUIL_INVALID', 'CUIL_MISSING'
             )))::int AS "identityCuil",
             (count(*) FILTER (WHERE issue.resolution_status = 'open' AND issue.issue_code IN (
               'CUIL_INVALID', 'CUIL_MISSING'
             )))::int AS "identityCuilOpen",
             (count(*) FILTER (WHERE issue.issue_code IN (
               'DATE_ORDER_INVALID', 'DATE_OUT_OF_RANGE'
             )))::int AS dates,
             (count(*) FILTER (WHERE issue.resolution_status = 'open' AND issue.issue_code IN (
               'DATE_ORDER_INVALID', 'DATE_OUT_OF_RANGE'
             )))::int AS "datesOpen"
      FROM data_quality_issue issue
      JOIN source_import_batch batch
        ON batch.id = issue.source_batch_id
       AND batch.validation_state = 'published'
    `),
    sql.query(`
      /* quality:overview-codes */
      SELECT issue.source_system AS source, issue.source_entity AS entity,
             issue.issue_code AS code, issue.severity,
             issue.resolution_status AS resolution, count(*)::int AS issues
      FROM data_quality_issue issue
      JOIN source_import_batch batch
        ON batch.id = issue.source_batch_id
       AND batch.validation_state = 'published'
      GROUP BY issue.source_system, issue.source_entity, issue.issue_code,
               issue.severity, issue.resolution_status
      ORDER BY issues DESC, source, entity, code, severity, resolution
    `),
    sql.query(`
      /* quality:overview-entities */
      SELECT issue.source_system AS source, issue.source_entity AS entity,
             count(*)::int AS "registeredIssues",
             (count(*) FILTER (WHERE issue.resolution_status = 'open'))::int AS "openIssues"
      FROM data_quality_issue issue
      JOIN source_import_batch batch
        ON batch.id = issue.source_batch_id
       AND batch.validation_state = 'published'
      GROUP BY issue.source_system, issue.source_entity
      ORDER BY "registeredIssues" DESC, source, entity
    `),
    sql.query(`
      /* quality:overview-sources */
      WITH published_sources AS (
        SELECT DISTINCT source_system
        FROM source_import_batch
        WHERE validation_state = 'published'
      ), published_issues AS (
        SELECT issue.*
        FROM data_quality_issue issue
        JOIN source_import_batch batch
          ON batch.id = issue.source_batch_id
         AND batch.validation_state = 'published'
      )
      SELECT source.source_system AS source,
             count(issue.id)::int AS "registeredIssues",
             (count(issue.id) FILTER (WHERE issue.resolution_status = 'open'))::int AS "openIssues"
      FROM published_sources source
      LEFT JOIN published_issues issue ON issue.source_system = source.source_system
      GROUP BY source.source_system
      ORDER BY source.source_system
    `),
    sql.query(`
      /* quality:overview-crosswalk */
      SELECT count(*)::int AS total,
             (count(*) FILTER (WHERE match_status = 'matched'))::int AS matched,
             (count(*) FILTER (WHERE match_status = 'ambiguous'))::int AS ambiguous,
             (count(*) FILTER (WHERE match_status = 'unmatched'))::int AS unmatched,
             (count(*) FILTER (WHERE match_status = 'rejected'))::int AS rejected
      FROM vw_crosswalk_persona
      WHERE valid_to IS NULL
    `)
  ]);

  const issues = {
    total: qualityNumber(summaryRow.total),
    open: qualityNumber(summaryRow.open),
    byResolution: {
      open: qualityNumber(summaryRow.open),
      accepted: qualityNumber(summaryRow.accepted),
      corrected: qualityNumber(summaryRow.corrected),
      rejected: qualityNumber(summaryRow.rejected)
    },
    bySeverity: {
      info: qualityNumber(summaryRow.info),
      warning: qualityNumber(summaryRow.warning),
      error: qualityNumber(summaryRow.error),
      critical: qualityNumber(summaryRow.critical)
    },
    distinctCodes: qualityNumber(summaryRow.distinctCodes),
    distinctEntities: qualityNumber(summaryRow.distinctEntities)
  };
  const domains = {
    payrollCoherence: {
      registeredIssues: qualityNumber(summaryRow.payrollCoherence),
      openIssues: qualityNumber(summaryRow.payrollCoherenceOpen),
      codes: ['SOURCE_MONTH_MISMATCH', 'SOURCE_PERIOD_MISMATCH']
    },
    identityCuil: {
      registeredIssues: qualityNumber(summaryRow.identityCuil),
      openIssues: qualityNumber(summaryRow.identityCuilOpen),
      codes: ['CUIL_INVALID', 'CUIL_MISSING']
    },
    dates: {
      registeredIssues: qualityNumber(summaryRow.dates),
      openIssues: qualityNumber(summaryRow.datesOpen),
      codes: ['DATE_ORDER_INVALID', 'DATE_OUT_OF_RANGE']
    }
  };
  const crosswalk = {
    total: qualityNumber(crosswalkRow.total),
    matched: qualityNumber(crosswalkRow.matched),
    ambiguous: qualityNumber(crosswalkRow.ambiguous),
    unmatched: qualityNumber(crosswalkRow.unmatched),
    rejected: qualityNumber(crosswalkRow.rejected)
  };
  crosswalk.reconciled = crosswalk.total === (
    crosswalk.matched + crosswalk.ambiguous + crosswalk.unmatched + crosswalk.rejected
  );
  const severityTotal = Object.values(issues.bySeverity).reduce((sum, value) => sum + value, 0);
  const domainTotal = Object.values(domains).reduce((sum, domain) => sum + domain.registeredIssues, 0);

  return {
    status: 200,
    payload: {
      ok: true,
      data: {
        issues,
        domains,
        crosswalk,
        reconciliation: {
          severityTotal,
          domainTotal,
          totalMatchesSeverity: issues.total === severityTotal,
          totalMatchesDomains: issues.total === domainTotal,
          openEqualsTotal: issues.open === issues.total
        },
        breakdowns: {
          codes: codeRows.map((row) => ({
            source: row.source,
            entity: row.entity,
            code: row.code,
            severity: row.severity,
            resolution: row.resolution,
            issues: qualityNumber(row.issues)
          })),
          entities: entityRows.map((row) => ({
            source: row.source,
            entity: row.entity,
            registeredIssues: qualityNumber(row.registeredIssues),
            openIssues: qualityNumber(row.openIssues)
          })),
          sources: sourceRows.map((row) => {
            const registeredIssues = qualityNumber(row.registeredIssues);
            return {
              source: row.source,
              registeredIssues,
              openIssues: qualityNumber(row.openIssues),
              trackingStatus: row.source === 'PERSONAS' && registeredIssues === 0
                ? 'controls_not_materialized'
                : 'materialized'
            };
          })
        }
      },
      meta: {
        authority: { labor: 'GRH', identityAuxiliary: 'PERSONAS' },
        metric: 'registered_data_quality_issues',
        crosswalkMetric: 'active_crosswalk_records',
        containsPersonalData: false,
        mutationAllowed: false,
        zeroTrackedIssuesDoesNotMeanClean: true
      }
    }
  };
}

/** Paginated internal queue with a deliberately narrow, non-PII projection. */
export async function qualityIssues(sql, req) {
  const filters = qualityIssueRequest(req);
  if (filters.error) return filters.error;
  const page = positiveInteger(queryValue(req, 'page', '1'), 1, 100000);
  const limit = positiveInteger(queryValue(req, 'limit', '25'), 25, 50);
  const scope = qualityIssueScope(filters);
  const listValues = [...scope.values, limit, (page - 1) * limit];
  const [countRows, rows] = await Promise.all([
    sql.query(`
      /* quality:issues-count */
      SELECT count(*)::int AS total
      FROM data_quality_issue issue
      JOIN source_import_batch batch
        ON batch.id = issue.source_batch_id
       AND batch.validation_state = 'published'
      WHERE ${scope.where}
    `, scope.values),
    sql.query(`
      /* quality:issues-list */
      SELECT issue.id::text AS "issueId", issue.source_system AS source,
             issue.source_entity AS entity, issue.issue_code AS code,
             issue.severity, issue.field_name AS field,
             issue.resolution_status AS resolution,
             issue.detected_at AS "detectedAt", issue.resolved_at AS "resolvedAt"
      FROM data_quality_issue issue
      JOIN source_import_batch batch
        ON batch.id = issue.source_batch_id
       AND batch.validation_state = 'published'
      WHERE ${scope.where}
      ORDER BY CASE issue.severity
                 WHEN 'critical' THEN 1 WHEN 'error' THEN 2
                 WHEN 'warning' THEN 3 ELSE 4
               END,
               issue.detected_at DESC, issue.id DESC
      LIMIT $${listValues.length - 1} OFFSET $${listValues.length}
    `, listValues)
  ]);
  const total = qualityNumber(countRows[0]?.total);
  return {
    status: 200,
    payload: {
      ok: true,
      data: rows.map((row) => ({
        issueId: row.issueId,
        source: row.source,
        entity: row.entity,
        code: row.code,
        severity: row.severity,
        field: row.field ?? null,
        resolution: row.resolution,
        detectedAt: qualityTimestamp(row.detectedAt),
        resolvedAt: qualityTimestamp(row.resolvedAt)
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit))
      },
      filters: {
        source: filters.source === 'all' ? null : filters.source,
        severity: filters.severity === 'all' ? null : filters.severity,
        entity: filters.entity === 'all' ? null : filters.entity,
        code: filters.code === 'all' ? null : filters.code,
        resolution: filters.resolution === 'all' ? null : filters.resolution
      },
      meta: {
        grain: 'data_quality_issue',
        containsPersonalData: false,
        containsSourceRecordIdentifiers: false,
        externalSharingAllowed: false,
        mutationAllowed: false,
        excludedFields: [
          'sourceBatchId', 'sourceId', 'canonicalId', 'observedValue',
          'details', 'resolutionNote', 'rawPayload'
        ]
      }
    }
  };
}

/** Published snapshot lineage; hashes are abbreviated and no manifest is exposed. */
export async function importLineage(sql) {
  const rows = await sql.query(`
    /* quality:lineage */
    SELECT batch.source_system AS source,
           batch.source_cutoff AS cutoff,
           batch.recorded_at AS "loadedAt",
           batch.validation_state AS validation,
           batch.source_row_count AS "sourceRowCount",
           batch.source_sha256 AS sha256,
           count(issue.id)::int AS "trackedIssues"
    FROM source_import_batch batch
    LEFT JOIN data_quality_issue issue ON issue.source_batch_id = batch.id
    WHERE batch.validation_state = 'published'
    GROUP BY batch.id, batch.source_system, batch.source_cutoff,
             batch.recorded_at, batch.validation_state,
             batch.source_row_count, batch.source_sha256
    ORDER BY batch.source_system, batch.source_cutoff DESC NULLS LAST,
             batch.recorded_at DESC, batch.id DESC
  `);
  const batches = rows.map((row) => {
    const sourceRowCount = row.sourceRowCount === null || row.sourceRowCount === undefined
      ? null
      : qualityNumber(row.sourceRowCount);
    const trackedIssues = qualityNumber(row.trackedIssues);
    return {
      source: row.source,
      cutoff: qualityTimestamp(row.cutoff),
      loadedAt: qualityTimestamp(row.loadedAt),
      validation: row.validation,
      sourceRowCount,
      sourceRowCountStatus: sourceRowCount === null ? 'not_reported' : 'reported',
      sha256Prefix: String(row.sha256 ?? '').trim().slice(0, 12) || null,
      trackedIssues,
      trackedIssuesStatus: row.source === 'PERSONAS' && trackedIssues === 0
        ? 'controls_not_materialized'
        : 'materialized'
    };
  });
  return {
    status: 200,
    payload: {
      ok: true,
      data: batches,
      summary: {
        publishedBatches: batches.length,
        reportedRowCounts: batches.filter((row) => row.sourceRowCountStatus === 'reported').length,
        notReportedRowCounts: batches.filter((row) => row.sourceRowCountStatus === 'not_reported').length
      },
      meta: {
        grain: 'source_import_batch',
        snapshotMode: true,
        liveSynchronization: false,
        zeroTrackedIssuesDoesNotMeanClean: true,
        hashRepresentation: 'sha256_first_12_hex_characters',
        excludedFields: ['batchId', 'sourceFileName', 'manifest', 'fullSha256']
      }
    }
  };
}

const LEAVE_ANNUAL_REASON_CODES = Object.freeze(['19', '21', '30']);

async function leaveSourceContext(sql) {
  const [source = null] = await sql.query(`
    /* leave-normative:source */
    SELECT run.id AS "importId", run.source_name AS name, run.source_sha256 AS sha256,
           run.source_cutoff AS "sourceCutoff", run.completed_at AS "importedAt", run.status
    FROM data_import_runs run
    WHERE run.status = 'completed'
      AND run.id IN (SELECT legacy_import_run_id FROM grh_effective_source_batch_v1)
      AND EXISTS (SELECT 1 FROM grh_effective_absences_v1 absence WHERE absence.import_run_id = run.id)
    ORDER BY run.completed_at DESC NULLS LAST, run.id DESC
    LIMIT 1
  `);
  const cutoff = isoDate(source?.sourceCutoff);
  if (!source || !cutoff || cutoff < ABSENCE_MIN_DATE) return null;
  return { ...source, cutoff };
}

function sourceNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function leaveMappingRow(row = {}) {
  return {
    reasonCode: row.reasonCode == null ? null : String(row.reasonCode),
    label: row.label || 'Sin etiqueta GRH',
    sourceConfiguration: {
      isLeave: absenceBoolean(row.isLeave),
      monthlyLimit: sourceNumber(row.monthlyLimit),
      annualLimit: sourceNumber(row.annualLimit),
      calendarDays: absenceBoolean(row.calendarDays),
      affectsAttendanceBonus: absenceBoolean(row.affectsAttendanceBonus),
      generatesDiscountedDays: absenceBoolean(row.generatesDiscountedDays),
      calculationMethod: row.calculationMethod || null,
    },
    observed: {
      events: absenceNumber(row.events),
      affectedContracts: absenceNumber(row.affectedContracts),
      sourceDeclaredDays: absenceNumber(row.sourceDeclaredDays),
    },
    policy: reasonPolicyMapping(row.reasonCode),
  };
}

export async function leaveNormative(sql) {
  const source = await leaveSourceContext(sql);
  if (!source) {
    return { status: 503, payload: { ok: false, code: 'LEAVE_SOURCE_NOT_LOADED', error: 'La fuente GRH de licencias no esta disponible' } };
  }

  const [[readiness = {}], reasonRows] = await Promise.all([
    sql.query(`
      /* leave-normative:readiness */
      WITH employees AS MATERIALIZED (
        SELECT company_id, legajo, activo, fecha_ingreso,
               source_payload #>> '{employment,seniorityYears}' AS seniority,
               source_payload #>> '{employment,dailyHours}' AS daily_hours,
               source_payload #>> '{employment,monthlyHours}' AS monthly_hours
        FROM grh_effective_employees_v1
      ), employee_counts AS (
        SELECT count(*)::int AS "employmentRecords",
               (count(*) FILTER (WHERE activo))::int AS "activeRecords",
               (count(*) FILTER (WHERE activo AND fecha_ingreso IS NOT NULL))::int AS "activeWithHireDate",
               (count(*) FILTER (WHERE activo AND fecha_ingreso IS NULL))::int AS "activeWithoutHireDate",
               (count(*) FILTER (WHERE activo AND fecha_ingreso IS NOT NULL
                  AND fecha_ingreso <= $1::date - interval '5 years'
                  AND COALESCE(CASE WHEN NULLIF(seniority, '') ~ '^-?[0-9]+(?:\\.[0-9]+)?$'
                                    THEN seniority::numeric ELSE NULL END, 0) = 0))::int AS "activeOldHireDateZeroSourceSeniority",
               (count(*) FILTER (WHERE activo AND NULLIF(daily_hours, '') IS NOT NULL))::int AS "activeWithDeclaredDailyHours",
               (count(*) FILTER (WHERE activo AND NULLIF(monthly_hours, '') IS NOT NULL))::int AS "activeWithDeclaredMonthlyHours"
        FROM employees
      ), absence_counts AS (
        SELECT count(*)::int AS "absenceSourceRows",
               (count(*) FILTER (WHERE fecha BETWEEN DATE '1990-01-01' AND $1::date))::int AS "absenceRowsWithinCoverage",
               (count(*) FILTER (WHERE fecha < DATE '1990-01-01'))::int AS "absenceRowsBeforeMinimum",
               (count(*) FILTER (WHERE fecha > $1::date))::int AS "absenceRowsAfterCutoff",
               (count(*) FILTER (WHERE fecha BETWEEN DATE '1990-01-01' AND $1::date AND fecha_hasta < fecha))::int AS "absenceInvertedRanges",
               (count(*) FILTER (WHERE fecha BETWEEN DATE '1990-01-01' AND $1::date AND (motivo_code IS NULL OR btrim(motivo_code) = '')))::int AS "absenceMissingReason",
               -- Only existence matters: duplicate employee keys must not multiply events.
               (count(*) FILTER (WHERE fecha BETWEEN DATE '1990-01-01' AND $1::date AND (a.company_id IS NULL OR a.legajo IS NULL OR (a.company_id, a.legajo) NOT IN (
                 SELECT company_id, legajo FROM employees WHERE company_id IS NOT NULL AND legajo IS NOT NULL
               ))))::int AS "absenceUnlinkedRows"
        FROM grh_effective_absences_v1 a
      ), leave_counts AS (
        SELECT count(*)::int AS "legacyLeaveRows",
               min(fecha_inicio) FILTER (WHERE fecha_inicio >= DATE '1900-01-01') AS "legacyLeaveMinDate",
               max(fecha_inicio) FILTER (WHERE fecha_inicio >= DATE '1900-01-01') AS "legacyLeaveMaxDate"
        FROM grh_effective_leaves_v1
      ), reason_count AS (
        SELECT count(*)::int AS "reasonCatalogRows"
        FROM grh_effective_catalog_rows_v1 WHERE catalog = 'absence_reasons'
      )
      SELECT e.*, a.*, l.*, c.*
      FROM employee_counts e CROSS JOIN absence_counts a CROSS JOIN leave_counts l CROSS JOIN reason_count c
    `, [source.cutoff]),
    sql.query(`
      /* leave-normative:reason-mapping */
      SELECT catalog.source_payload #>> '{sourceKey,reasonCode}' AS "reasonCode",
             COALESCE(NULLIF(btrim(catalog.label), ''), 'Sin etiqueta GRH') AS label,
             catalog.source_payload ->> 'isLeave' AS "isLeave",
             catalog.source_payload ->> 'monthlyLimit' AS "monthlyLimit",
             catalog.source_payload ->> 'annualLimit' AS "annualLimit",
             catalog.source_payload ->> 'calendarDays' AS "calendarDays",
             catalog.source_payload ->> 'affectsAttendanceBonus' AS "affectsAttendanceBonus",
             catalog.source_payload ->> 'generatesDiscountedDays' AS "generatesDiscountedDays",
             catalog.source_payload ->> 'calculationMethod' AS "calculationMethod",
             -- The equality join guarantees a nonnull motivo_code only on matched absences.
             count(absence.motivo_code)::int AS events,
             count(DISTINCT contract.id)::int AS "affectedContracts",
             COALESCE(sum(absence.dias), 0)::numeric AS "sourceDeclaredDays"
      FROM grh_effective_catalog_rows_v1 catalog
      LEFT JOIN grh_effective_absences_v1 absence
        ON absence.motivo_code = catalog.source_payload #>> '{sourceKey,reasonCode}'
       AND absence.fecha BETWEEN DATE '1990-01-01' AND $1::date
      LEFT JOIN employment_contract contract
        ON contract.source_system = 'GRH'
       AND contract.legacy_company_id = absence.company_id
       AND contract.legacy_legajo = absence.legajo
      WHERE catalog.catalog = 'absence_reasons'
      GROUP BY catalog.source_key, catalog.label, catalog.source_payload
      ORDER BY
        CASE
          WHEN catalog.source_payload #>> '{sourceKey,reasonCode}' ~ '^[0-9]+$'
            THEN (catalog.source_payload #>> '{sourceKey,reasonCode}')::int
          ELSE NULL
        END NULLS LAST,
        catalog.source_payload #>> '{sourceKey,reasonCode}'
    `, [source.cutoff]),
  ]);

  const mappings = reasonRows.map(leaveMappingRow);
  const conflictStatuses = new Set(['configuration_conflict', 'requires_version_check', 'requires_local_rule', 'unmapped']);
  const mappingConflicts = mappings.filter((row) => conflictStatuses.has(row.policy.status)).length;
  const catalog = getTitleViCatalog();
  return {
    status: 200,
    payload: {
      ok: true,
      data: {
        legal: catalog,
        readiness: {
          employment: {
            records: absenceNumber(readiness.employmentRecords),
            activeRecords: absenceNumber(readiness.activeRecords),
            activeWithHireDate: absenceNumber(readiness.activeWithHireDate),
            activeWithoutHireDate: absenceNumber(readiness.activeWithoutHireDate),
            activeOldHireDateZeroSourceSeniority: absenceNumber(readiness.activeOldHireDateZeroSourceSeniority),
            recognizedSeniorityStatus: 'not_homologated',
          },
          absences: {
            sourceRows: absenceNumber(readiness.absenceSourceRows),
            rowsWithinCoverage: absenceNumber(readiness.absenceRowsWithinCoverage),
            excludedBeforeMinimum: absenceNumber(readiness.absenceRowsBeforeMinimum),
            excludedAfterCutoff: absenceNumber(readiness.absenceRowsAfterCutoff),
            invertedRanges: absenceNumber(readiness.absenceInvertedRanges),
            missingReason: absenceNumber(readiness.absenceMissingReason),
            unlinkedRows: absenceNumber(readiness.absenceUnlinkedRows),
            sourceDeclaredDaysSemantics: ABSENCE_UNIT_SEMANTICS,
          },
          legacyLeaves: {
            rows: absenceNumber(readiness.legacyLeaveRows),
            minDate: isoDate(readiness.legacyLeaveMinDate),
            maxDate: isoDate(readiness.legacyLeaveMaxDate),
            status: 'historical_not_current_ledger',
          },
          schedules: {
            activeWithDeclaredDailyHours: absenceNumber(readiness.activeWithDeclaredDailyHours),
            activeWithDeclaredMonthlyHours: absenceNumber(readiness.activeWithDeclaredMonthlyHours),
            declaredValuesStatus: 'source_master_data_not_worked_hours',
          },
          workedHours: {
            status: 'not_calculable',
            reasons: ['current_shift_assignments_unavailable', 'current_time_punches_unavailable', 'current_holiday_calendar_unavailable', 'partial_leave_intervals_unavailable'],
          },
          leaveBalance: {
            status: 'not_calculable',
            reasons: ['current_entitlement_ledger_unavailable', 'approved_case_decisions_unavailable', 'carryover_not_reconciled'],
          },
          reasonCatalog: {
            rows: absenceNumber(readiness.reasonCatalogRows),
            mappingConflicts,
            authority: 'GRH_configuration_is_not_verified_law',
          },
        },
        mappings,
      },
      meta: {
        authority: ['Ley 5811 Titulo VI', 'Ley 5892', 'Ordenanza Junin 1021/2025', 'GRH'],
        policyVersionId: catalog.version,
        legalVerifiedAt: catalog.verifiedAt,
        calculationPolicy: 'fail_closed',
        legalDecisionAllowed: false,
        containsPersonalData: false,
        source: { importId: source.importId, name: source.name, cutoff: source.cutoff, importedAt: source.importedAt },
      },
    },
  };
}

export async function leavePreview(sql, req) {
  const source = await leaveSourceContext(sql);
  if (!source) {
    return { status: 503, payload: { ok: false, code: 'LEAVE_SOURCE_NOT_LOADED', error: 'La fuente GRH de licencias no esta disponible' } };
  }
  const companyIdText = boundedQueryValue(req, 'companyId', 32);
  const legajo = boundedQueryValue(req, 'legajo', 64);
  if (!companyIdText || !/^\d+$/.test(companyIdText) || !legajo) {
    return { status: 400, payload: { ok: false, code: 'LEAVE_EMPLOYEE_REQUIRED', error: 'Selecciona una empresa y un legajo validos' } };
  }
  const companyId = Number(companyIdText);
  if (!Number.isSafeInteger(companyId)) {
    return { status: 400, payload: { ok: false, code: 'LEAVE_COMPANY_INVALID', error: 'Empresa invalida' } };
  }
  const catalog = getTitleViCatalog();
  const sourceYear = Number(source.cutoff.slice(0, 4));
  const supportedYears = catalog.applicability.supportedEvaluationYears
    .filter((candidate) => Number.isInteger(candidate) && candidate <= sourceYear);
  const yearText = boundedQueryValue(req, 'year', 4) || String(supportedYears.at(-1) || '');
  if (!/^\d{4}$/.test(yearText) || !supportedYears.includes(Number(yearText))) {
    return {
      status: 422,
      payload: {
        ok: false,
        code: 'LEAVE_YEAR_OUTSIDE_POLICY_VERSION',
        error: supportedYears.length
          ? `La politica normativa vigente solo habilita la evaluacion orientativa para ${supportedYears.join(', ')}`
          : 'La politica normativa no tiene un periodo compatible con la fuente GRH',
      },
    };
  }
  const year = Number(yearText);
  const rangeFrom = `${yearText}-01-01`;
  const rangeTo = year === sourceYear ? source.cutoff : `${yearText}-12-31`;
  const [employeeRow = null] = await sql.query(`
    /* leave-preview:employee */
    SELECT company_id AS "companyId", legajo, nombre, activo,
           fecha_ingreso AS "hireDate", fecha_egreso AS "exitDate",
           sector, categoria, convenio, cargo,
           source_payload #>> '{employment,seniorityYears}' AS "sourceSeniorityYears",
           source_payload #>> '{employment,seniorityMonths}' AS "sourceSeniorityMonths",
           source_payload #>> '{employment,dailyHours}' AS "declaredDailyHours",
           source_payload #>> '{employment,monthlyHours}' AS "declaredMonthlyHours"
    FROM grh_effective_employees_v1
    WHERE company_id = $1 AND legajo = $2
    LIMIT 1
  `, [companyId, legajo]);
  if (!employeeRow) {
    return { status: 404, payload: { ok: false, code: 'LEAVE_EMPLOYEE_NOT_FOUND', error: 'No se encontro el legajo solicitado' } };
  }

  const observedRows = await sql.query(`
    /* leave-preview:observed-annual-events */
    SELECT absence.motivo_code AS "reasonCode",
           COALESCE(NULLIF(btrim(catalog.label), ''), 'Sin etiqueta GRH') AS label,
           count(*)::int AS events,
           COALESCE(sum(absence.dias), 0)::numeric AS "sourceDeclaredDays"
    FROM grh_effective_absences_v1 absence
    LEFT JOIN grh_effective_catalog_rows_v1 catalog
      ON catalog.catalog = 'absence_reasons'
     AND catalog.source_payload #>> '{sourceKey,reasonCode}' = absence.motivo_code
    WHERE absence.company_id = $1 AND absence.legajo = $2
      AND absence.fecha BETWEEN $3::date AND $4::date
      AND absence.motivo_code = ANY($5::text[])
      AND (absence.fecha_hasta IS NULL OR absence.fecha_hasta >= absence.fecha)
    GROUP BY absence.motivo_code, catalog.label
    ORDER BY absence.motivo_code
  `, [companyId, legajo, rangeFrom, rangeTo, LEAVE_ANNUAL_REASON_CODES]);

  const annualReference = annualLeaveReference({ hireDate: isoDate(employeeRow.hireDate), year });
  const observed = observedRows.map((row) => ({
    reasonCode: row.reasonCode,
    label: row.label,
    events: absenceNumber(row.events),
    sourceDeclaredDays: absenceNumber(row.sourceDeclaredDays),
    semantics: 'Evidencia GRH; no equivale a licencia aprobada, consumo conciliado ni saldo.',
  }));
  return {
    status: 200,
    payload: {
      ok: true,
      data: {
        employee: {
          companyId: employeeRow.companyId,
          legajo: employeeRow.legajo,
          name: employeeRow.nombre || 'Sin nombre informado',
          activeAdministrativeProxy: employeeRow.activo === true,
          hireDate: isoDate(employeeRow.hireDate),
          exitDate: isoDate(employeeRow.exitDate),
          sector: employeeRow.sector || null,
          category: employeeRow.categoria || null,
          agreement: employeeRow.convenio || null,
          role: employeeRow.cargo || null,
        },
        evaluation: { year, referenceDate: `${yearText}-12-31`, sourceCoverageTo: rangeTo },
        annualOrdinary: {
          ...annualReference,
          status: annualReference.status === 'conditional' ? 'conditional' : 'not_calculable',
          interpretation: 'Referencia orientativa basada en fecha de ingreso GRH; no es saldo, concesion ni acto administrativo.',
          observedGrhEvents: observed,
          observedSourceDeclaredDays: observed.reduce((sum, row) => sum + row.sourceDeclaredDays, 0),
          balance: null,
          approval: null,
        },
        healthLeave: {
          status: 'not_calculable',
          reason: 'Requiere control medico, cargas familiares, recidiva, antiguedad reconocida y decision autorizada.',
          exactFiveYearBoundaryPolicy: 'human_legal_review_required',
        },
        workedHours: {
          status: 'not_calculable',
          declaredSchedule: {
            dailyHours: sourceNumber(employeeRow.declaredDailyHours),
            monthlyHours: sourceNumber(employeeRow.declaredMonthlyHours),
            semantics: 'Carga horaria declarada en el maestro GRH; no son horas efectivamente trabajadas.',
          },
          missingFacts: ['currentShiftAssignment', 'currentTimePunches', 'currentHolidayCalendar', 'authorizedPartialAbsences'],
        },
        sourceSeniority: {
          years: sourceNumber(employeeRow.sourceSeniorityYears),
          months: sourceNumber(employeeRow.sourceSeniorityMonths),
          status: 'source_value_not_homologated',
        },
        sources: [
          ...catalog.sources
            .filter((item) => ['ley-5811-consolidada', 'ley-5892-estatuto-municipal', 'ordenanza-junin-1021-2025'].includes(item.id))
            .map((item) => ({ ...item, verifiedAt: catalog.verifiedAt })),
          {
            id: 'grh-source-snapshot',
            label: 'GRH - evidencia laboral y eventos registrados',
            authority: 'Municipalidad de Junin',
            scope: 'Fecha de ingreso y eventos GRH; no acredita antiguedad reconocida, aprobacion ni saldo',
            status: 'source_snapshot',
            asOf: source.cutoff,
          },
        ],
      },
      meta: {
        authority: 'GRH + catalogo tecnico Ley 5811 Titulo VI',
        policyVersionId: catalog.version,
        applicabilityProfileId: 'junin-ordenanza-1021-2025-fiscal-2026-pending-category-validation',
        engineVersion: 'annual-leave-reference.v1',
        status: 'decision_support_only',
        containsPersonalData: true,
        externalSharingAllowed: false,
        legalDecisionAllowed: false,
        source: { importId: source.importId, cutoff: source.cutoff, importedAt: source.importedAt },
      },
    },
  };
}

const MANAGEMENT_PREVIOUS = Object.freeze({
  id: 'previous_full',
  label: 'Gestión anterior',
  from: '2019-12-10',
  to: '2023-12-08',
});
const MANAGEMENT_CURRENT = Object.freeze({
  id: 'current',
  label: 'Gestión actual',
  from: '2023-12-09',
  expectedTo: '2027-12-08',
});
const MANAGEMENT_GARDEN_SECTOR_CODES = new Set([
  '17', '18', '19', '20', '21', '22', '23', '24', '25',
  '26', '27', '31', '33', '36', '37', '38', '39', '40',
]);

function managementUtc(value) {
  return new Date(`${value}T00:00:00.000Z`);
}

function managementIso(value) {
  return value.toISOString().slice(0, 10);
}

function managementAddDays(value, days) {
  const date = managementUtc(value);
  date.setUTCDate(date.getUTCDate() + days);
  return managementIso(date);
}

function managementAddYears(value, years) {
  const date = managementUtc(value);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return managementIso(date);
}

function managementInclusiveDays(from, to) {
  return Math.floor((managementUtc(to) - managementUtc(from)) / 86400000) + 1;
}

function managementCompleteMonthRange(from, to) {
  const first = managementUtc(from);
  if (first.getUTCDate() !== 1) {
    first.setUTCMonth(first.getUTCMonth() + 1, 1);
  }
  const afterLast = managementUtc(to);
  afterLast.setUTCDate(afterLast.getUTCDate() + 1);
  const last = new Date(Date.UTC(afterLast.getUTCFullYear(), afterLast.getUTCMonth(), 0));
  if (first > last) return null;
  return { from: managementIso(first), to: managementIso(last) };
}

function managementMonthCount(from, to) {
  const start = managementUtc(from);
  const end = managementUtc(to);
  return (end.getUTCFullYear() - start.getUTCFullYear()) * 12
    + end.getUTCMonth() - start.getUTCMonth() + 1;
}

function managementWindowSql(windows) {
  const values = [];
  const placeholders = windows.map((window) => {
    values.push(window.id, window.from, window.to);
    const offset = values.length - 2;
    return `($${offset}::text, $${offset + 1}::date, $${offset + 2}::date)`;
  });
  return { values, sql: placeholders.join(',\n        ') };
}

function managementNumber(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function managementMetric(row = {}, window = {}) {
  const hires = managementNumber(row.hires);
  const exits = managementNumber(row.exits);
  return {
    range: { from: window.from || isoDate(row.from), to: window.to || isoDate(row.to) },
    elapsedDays: managementInclusiveDays(window.from || isoDate(row.from), window.to || isoDate(row.to)),
    partial: Boolean(window.partial),
    future: Boolean(window.future),
    hires,
    hirePersons: managementNumber(row.hirePersons),
    exits,
    exitPersons: managementNumber(row.exitPersons),
    balance: hires - exits,
    absenceEvents: managementNumber(row.absenceEvents),
    affectedContracts: managementNumber(row.affectedContracts),
    sourceDeclaredDays: managementNumber(row.sourceDeclaredDays),
  };
}

function managementPercent(current, previous) {
  return previous === 0 ? null : Math.round(((current - previous) / previous) * 1000) / 10;
}

function managementBudgetProjection() {
  const result = budgetApproved();
  if (result.status !== 200) {
    return {
      status: 'approved_budget_source_invalid',
      available: false,
      label: 'Presupuesto aprobado',
      reason: 'La fuente oficial no superó la validación de integridad.',
      detailPath: '/presupuesto-control',
    };
  }
  const { data } = result.payload;
  return {
    status: 'approved_budget_loaded',
    available: true,
    label: `Presupuesto aprobado ${data.fiscalYear}`,
    fiscalYear: data.fiscalYear,
    currency: data.currency,
    approvedExpenditures: data.approved.expenditures,
    source: {
      title: data.source.title,
      legalInstrument: data.source.legalInstrument,
      cutoff: data.source.cutoff,
      url: data.source.url,
    },
    execution: {
      status: data.execution.status,
      available: data.execution.available,
    },
    detailPath: '/presupuesto-control',
  };
}

function managementSectorProjection(rows, grouping) {
  const projected = new Map();
  for (const row of rows) {
    const garden = String(row.companyId ?? '') === '101'
      && MANAGEMENT_GARDEN_SECTOR_CODES.has(String(row.sectorCode ?? ''));
    const label = grouping === 'garden_sector_family_v1' && garden
      ? 'Sectores de jardines'
      : String(row.label || 'Sin clasificación sectorial');
    const target = projected.get(label) || {
      label,
      previousContractMonths: 0,
      currentContractMonths: 0,
      previousEvents: 0,
      currentEvents: 0,
      previousAffectedContracts: 0,
      currentAffectedContracts: 0,
      sourceLabels: new Set(),
      qualityStates: new Set(),
    };
    target.previousContractMonths += managementNumber(row.previousContractMonths);
    target.currentContractMonths += managementNumber(row.currentContractMonths);
    target.previousEvents += managementNumber(row.previousEvents);
    target.currentEvents += managementNumber(row.currentEvents);
    target.previousAffectedContracts += managementNumber(row.previousAffectedContracts);
    target.currentAffectedContracts += managementNumber(row.currentAffectedContracts);
    target.sourceLabels.add(String(row.label || 'Sin clasificación sectorial'));
    target.qualityStates.add(String(row.quality || 'unknown'));
    projected.set(label, target);
  }
  return [...projected.values()]
    .map((row) => ({
      label: row.label,
      previousContractMonths: row.previousContractMonths,
      currentContractMonths: row.currentContractMonths,
      previousEvents: row.previousEvents,
      currentEvents: row.currentEvents,
      previousAffectedContracts: row.previousAffectedContracts,
      currentAffectedContracts: row.currentAffectedContracts,
      previousEventsPer100ContractMonths: row.previousContractMonths
        ? Math.round((row.previousEvents / row.previousContractMonths) * 10000) / 100
        : null,
      currentEventsPer100ContractMonths: row.currentContractMonths
        ? Math.round((row.currentEvents / row.currentContractMonths) * 10000) / 100
        : null,
      sourceLabels: [...row.sourceLabels].sort((a, b) => a.localeCompare(b, 'es')),
      quality: row.qualityStates.size === 1 ? [...row.qualityStates][0] : 'mixed',
    }))
    .sort((a, b) => (b.currentContractMonths + b.previousContractMonths)
      - (a.currentContractMonths + a.previousContractMonths) || a.label.localeCompare(b.label, 'es'));
}

/**
 * Compara dos gestiones con ventanas exactas y una base temporal equivalente.
 * El contrato es agregado: no publica nombres, documentos ni identificadores de legajo.
 */
export const MANAGEMENT_ANALYTICS_QUERIES = Object.freeze(['metrics', 'payroll-comparison', 'sectors', 'quality']);
// Directory cost probes: source-only reconstruction, per-row lifecycle projection, per-row current native read (the page).
export const DIRECTORY_PROBES = Object.freeze(['directory-source', 'directory-lifecycle', 'directory-current']);
export async function managementAnalytics(sql, { probe = null, sequential = false, report = null, now = null } = {}) {
  const managementNow = () => { try { const value = (now ?? (() => performance.now()))(); return Number.isFinite(value) ? value : null; } catch { return null; } };
  const managementElapsed = (from) => { const to = managementNow(); return from === null || to === null ? null : Math.max(0, Math.round(to - from)); };
  const managementReport = (diagnostic) => { try { const pending = report?.(Object.freeze(diagnostic)); if (pending && typeof pending.then === 'function') void Promise.resolve(pending).catch(() => {}); } catch {} };
  if (probe !== null && !MANAGEMENT_ANALYTICS_QUERIES.includes(probe)) return { status: 400, payload: { ok: false, code: 'MANAGEMENT_PROBE_INVALID', error: 'La consulta de diagnóstico no existe.' } };
  const [source = null] = await sql.query(`
    /* management:source */
    SELECT id AS "batchId", source_cutoff AS "sourceCutoff",
           recorded_at AS "loadedAt", validation_state AS status
    FROM grh_effective_source_batch_v1
    WHERE source_system = 'GRH' AND validation_state = 'published'
    ORDER BY source_cutoff DESC, recorded_at DESC, id DESC
    LIMIT 1
  `);
  const cutoff = isoDate(source?.sourceCutoff);
  if (!source || !cutoff || cutoff < MANAGEMENT_CURRENT.from) {
    return {
      status: 503,
      payload: { ok: false, code: 'MANAGEMENT_SOURCE_NOT_LOADED', error: 'La fuente GRH comparable no está disponible.' },
    };
  }

  const currentTo = cutoff < MANAGEMENT_CURRENT.expectedTo ? cutoff : MANAGEMENT_CURRENT.expectedTo;
  const currentDays = managementInclusiveDays(MANAGEMENT_CURRENT.from, currentTo);
  const previousComparableTo = managementAddDays(MANAGEMENT_PREVIOUS.from, currentDays - 1) < MANAGEMENT_PREVIOUS.to
    ? managementAddDays(MANAGEMENT_PREVIOUS.from, currentDays - 1)
    : MANAGEMENT_PREVIOUS.to;
  const periodWindows = [
    { ...MANAGEMENT_PREVIOUS, partial: false },
    {
      id: 'previous_comparable', label: 'Gestión anterior a igual antigüedad',
      from: MANAGEMENT_PREVIOUS.from, to: previousComparableTo, partial: false,
    },
    {
      id: MANAGEMENT_CURRENT.id, label: MANAGEMENT_CURRENT.label,
      from: MANAGEMENT_CURRENT.from, to: currentTo,
      partial: currentTo < MANAGEMENT_CURRENT.expectedTo,
    },
  ];

  const managementYearWindows = [];
  const managementYearPairs = [];
  for (let index = 0; index < 4; index += 1) {
    const previousFrom = managementAddYears(MANAGEMENT_PREVIOUS.from, index);
    const previousNaturalTo = managementAddDays(managementAddYears(previousFrom, 1), -1);
    const previousFullTo = previousNaturalTo < MANAGEMENT_PREVIOUS.to ? previousNaturalTo : MANAGEMENT_PREVIOUS.to;
    const currentFrom = managementAddYears(MANAGEMENT_CURRENT.from, index);
    if (currentFrom > currentTo) {
      const previousId = `management-year-previous-${index + 1}`;
      managementYearWindows.push({ id: previousId, from: previousFrom, to: previousFullTo, partial: false });
      managementYearPairs.push({ index: index + 1, previousId, currentId: null, currentStatus: 'future' });
      continue;
    }
    const currentNaturalTo = managementAddDays(managementAddYears(currentFrom, 1), -1);
    const currentYearTo = currentNaturalTo < currentTo ? currentNaturalTo : currentTo;
    const elapsed = managementInclusiveDays(currentFrom, currentYearTo);
    const previousComparableYearTo = managementAddDays(previousFrom, elapsed - 1) < previousFullTo
      ? managementAddDays(previousFrom, elapsed - 1)
      : previousFullTo;
    const previousId = `management-year-previous-${index + 1}`;
    const currentId = `management-year-current-${index + 1}`;
    managementYearWindows.push(
      { id: previousId, from: previousFrom, to: previousComparableYearTo, partial: previousComparableYearTo < previousFullTo },
      { id: currentId, from: currentFrom, to: currentYearTo, partial: currentYearTo < currentNaturalTo },
    );
    managementYearPairs.push({ index: index + 1, previousId, currentId, currentStatus: currentYearTo < currentNaturalTo ? 'partial' : 'complete' });
  }

  const calendarWindows = [];
  for (let year = 2019; year <= Number(currentTo.slice(0, 4)); year += 1) {
    const naturalFrom = `${year}-01-01`;
    const naturalTo = `${year}-12-31`;
    calendarWindows.push({
      id: `calendar-${year}`,
      year,
      from: naturalFrom < MANAGEMENT_PREVIOUS.from ? MANAGEMENT_PREVIOUS.from : naturalFrom,
      to: naturalTo > currentTo ? currentTo : naturalTo,
      partial: naturalFrom < MANAGEMENT_PREVIOUS.from || naturalTo > currentTo,
      transition: year === 2023,
    });
  }

  const metricWindows = [...periodWindows, ...managementYearWindows, ...calendarWindows];
  const metricScope = managementWindowSql(metricWindows);
  const payrollPrevious = managementCompleteMonthRange(MANAGEMENT_PREVIOUS.from, previousComparableTo);
  const payrollCurrent = managementCompleteMonthRange(MANAGEMENT_CURRENT.from, currentTo);

  const managementQueries = [
    ['metrics', () => sql.query(`
      /* management:metrics */
      -- The effective absence view is evaluated once and reused by every window: the curated
      -- view costs a key function per base row, so one evaluation per window would not finish
      -- inside the function budget.
      WITH windows(id, date_from, date_to) AS (
        VALUES ${metricScope.sql}
      ), absence AS MATERIALIZED (
        SELECT absence.company_id, absence.legajo, absence.fecha, absence.dias
        FROM grh_effective_absences_v1 absence
        WHERE absence.fecha BETWEEN (SELECT min(date_from) FROM windows) AND (SELECT max(date_to) FROM windows)
      ), hire AS (
        SELECT period.id, count(contract.id)::int AS hires, count(DISTINCT contract.person_id)::int AS hire_persons
        FROM windows period
        LEFT JOIN employment_contract contract ON contract.start_date BETWEEN period.date_from AND period.date_to
        GROUP BY period.id
      ), departure AS (
        SELECT period.id, count(contract.id)::int AS exits, count(DISTINCT contract.person_id)::int AS exit_persons
        FROM windows period
        LEFT JOIN employment_contract contract ON contract.end_date BETWEEN period.date_from AND period.date_to
        GROUP BY period.id
      ), event AS (
        SELECT period.id, count(absence.fecha)::int AS absence_events,
               COALESCE(sum(absence.dias), 0)::numeric AS source_declared_days
        FROM windows period
        LEFT JOIN absence ON absence.fecha BETWEEN period.date_from AND period.date_to
        GROUP BY period.id
      ), affected AS (
        SELECT period.id, count(DISTINCT contract.id)::int AS affected_contracts
        FROM windows period
        JOIN absence ON absence.fecha BETWEEN period.date_from AND period.date_to
        JOIN employment_contract contract
          ON contract.legacy_company_id = absence.company_id
         AND contract.legacy_legajo = absence.legajo
        GROUP BY period.id
      )
      SELECT period.id, period.date_from AS "from", period.date_to AS "to",
             hire.hires, hire.hire_persons AS "hirePersons",
             departure.exits, departure.exit_persons AS "exitPersons",
             event.absence_events AS "absenceEvents",
             COALESCE(affected.affected_contracts, 0)::int AS "affectedContracts",
             event.source_declared_days AS "sourceDeclaredDays"
      FROM windows period
      JOIN hire USING (id)
      JOIN departure USING (id)
      JOIN event USING (id)
      LEFT JOIN affected USING (id)
    `, metricScope.values)],
    ['payroll-comparison', () => sql.query(`
      /* management:payroll-comparison */
      WITH windows(window_key, from_date, to_date) AS (
        VALUES ('previous'::text, $1::date, $2::date),
               ('current'::text, $3::date, $4::date)
      ), absence AS MATERIALIZED (
        SELECT absence.company_id, absence.legajo, absence.fecha
        FROM grh_effective_absences_v1 absence
        WHERE absence.fecha BETWEEN $1::date AND $2::date OR absence.fecha BETWEEN $3::date AND $4::date
      ), contract_month AS (
        SELECT fact.employment_contract_id,
               date_trunc('month', fact.payroll_date)::date AS period_month
        FROM grh_effective_payroll_monthly_fact_v1 fact
        JOIN grh_effective_payroll_run_v1 run ON run.id = fact.payroll_run_id
        WHERE run.closure_status = 'closed' AND fact.net_payable IS NOT NULL
          AND (fact.payroll_date BETWEEN $1::date AND $2::date
            OR fact.payroll_date BETWEEN $3::date AND $4::date)
        GROUP BY fact.employment_contract_id, date_trunc('month', fact.payroll_date)::date
      ), denominator AS (
        SELECT period.window_key, count(*)::int AS "contractMonths",
               count(DISTINCT contract_month.period_month)::int AS "closedMonths"
        FROM windows period
        JOIN contract_month ON contract_month.period_month
          BETWEEN date_trunc('month', period.from_date)::date AND date_trunc('month', period.to_date)::date
        GROUP BY period.window_key
      ), numerator AS (
        SELECT period.window_key, count(*)::int AS "totalEvents",
               count(*) FILTER (WHERE contract_month.employment_contract_id IS NOT NULL)::int AS "alignedEvents",
               count(*) FILTER (WHERE contract_month.employment_contract_id IS NULL)::int AS "excludedEvents",
               count(DISTINCT contract.id) FILTER (WHERE contract_month.employment_contract_id IS NOT NULL)::int
                 AS "affectedAlignedContracts"
        FROM windows period
        JOIN absence ON absence.fecha BETWEEN period.from_date AND period.to_date
        LEFT JOIN employment_contract contract
          ON contract.legacy_company_id = absence.company_id AND contract.legacy_legajo = absence.legajo
        LEFT JOIN contract_month ON contract_month.employment_contract_id = contract.id
          AND contract_month.period_month = date_trunc('month', absence.fecha)::date
        GROUP BY period.window_key
      )
      SELECT denominator.window_key AS id, denominator."contractMonths", denominator."closedMonths",
             numerator."totalEvents", numerator."alignedEvents", numerator."excludedEvents",
             numerator."affectedAlignedContracts",
             round(denominator."contractMonths"::numeric / NULLIF(denominator."closedMonths", 0), 1)
               AS "averageLiquidated",
             round(100 * numerator."alignedEvents"::numeric / NULLIF(denominator."contractMonths", 0), 2)
               AS "eventsPer100ContractMonths"
      FROM denominator JOIN numerator USING (window_key)
      ORDER BY denominator.window_key
    `, [payrollPrevious.from, payrollPrevious.to, payrollCurrent.from, payrollCurrent.to])],
    ['sectors', () => sql.query(`
      /* management:sectors */
      WITH windows(window_key, from_date, to_date) AS (
        VALUES ('previous'::text, $1::date, $2::date),
               ('current'::text, $3::date, $4::date)
      ), absence AS MATERIALIZED (
        SELECT absence.company_id, absence.legajo, absence.fecha
        FROM grh_effective_absences_v1 absence
        WHERE absence.fecha BETWEEN $1::date AND $2::date OR absence.fecha BETWEEN $3::date AND $4::date
      ), contract_month_raw AS (
        SELECT fact.employment_contract_id,
               date_trunc('month', fact.payroll_date)::date AS period_month,
               count(DISTINCT fact.dominant_sector_source_id)::int AS sector_code_count,
               CASE WHEN count(DISTINCT fact.dominant_sector_source_id) = 1
                 THEN min(fact.dominant_sector_source_id) END AS sector_code
        FROM grh_effective_payroll_monthly_fact_v1 fact
        JOIN grh_effective_payroll_run_v1 run ON run.id = fact.payroll_run_id
        WHERE run.closure_status = 'closed' AND fact.net_payable IS NOT NULL
          AND (fact.payroll_date BETWEEN $1::date AND $2::date
            OR fact.payroll_date BETWEEN $3::date AND $4::date)
        GROUP BY fact.employment_contract_id, date_trunc('month', fact.payroll_date)::date
      ), contract_month AS (
        SELECT raw.employment_contract_id, raw.period_month,
               contract.legacy_company_id AS company_id, raw.sector_code,
               CASE WHEN raw.sector_code_count > 1 THEN 'quality:ambiguous_sector'
                    WHEN raw.sector_code_count = 0 THEN 'quality:missing_sector'
                    WHEN catalog.source_key IS NULL THEN concat('unmatched:', contract.legacy_company_id, ':', raw.sector_code)
                    ELSE concat('sector:', contract.legacy_company_id, ':', raw.sector_code) END AS sector_key,
               CASE WHEN raw.sector_code_count > 1 THEN 'Sector ambiguo en el mes'
                    WHEN raw.sector_code_count = 0 THEN 'Sin sector en la liquidación'
                    WHEN catalog.source_key IS NULL THEN concat('Sector sin catálogo (', raw.sector_code, ')')
                    ELSE catalog.source_payload ->> 'name' END AS sector_label,
               CASE WHEN raw.sector_code_count > 1 THEN 'ambiguous'
                    WHEN raw.sector_code_count = 0 THEN 'missing'
                    WHEN catalog.source_key IS NULL THEN 'unmatched_catalog' ELSE 'matched' END AS sector_quality
        FROM contract_month_raw raw
        JOIN employment_contract contract ON contract.id = raw.employment_contract_id
        LEFT JOIN grh_effective_catalog_rows_v1 catalog ON catalog.catalog = 'sectors'
          AND catalog.source_payload #>> '{sourceKey,companyCode}' = contract.legacy_company_id::text
          AND catalog.source_payload #>> '{sourceKey,sectorCode}' = raw.sector_code
      ), denominator AS (
        SELECT period.window_key, contract_month.sector_key, contract_month.sector_label,
               contract_month.company_id, contract_month.sector_code, contract_month.sector_quality,
               count(*)::int AS contract_months
        FROM windows period JOIN contract_month ON contract_month.period_month
          BETWEEN date_trunc('month', period.from_date)::date AND date_trunc('month', period.to_date)::date
        GROUP BY period.window_key, contract_month.sector_key, contract_month.sector_label,
                 contract_month.company_id, contract_month.sector_code, contract_month.sector_quality
      ), event_rows AS (
        SELECT period.window_key,
               contract.id AS employment_contract_id,
               CASE WHEN contract.id IS NULL THEN 'quality:unlinked_contract'
                    WHEN contract_month.employment_contract_id IS NULL THEN 'quality:no_closed_payroll_contract_month'
                    ELSE contract_month.sector_key END AS sector_key,
               CASE WHEN contract.id IS NULL THEN 'Evento sin contrato canónico'
                    WHEN contract_month.employment_contract_id IS NULL THEN 'Evento sin contrato-mes liquidado cerrado'
                    ELSE contract_month.sector_label END AS sector_label,
               contract_month.company_id, contract_month.sector_code,
               CASE WHEN contract.id IS NULL THEN 'unlinked_contract'
                    WHEN contract_month.employment_contract_id IS NULL THEN 'no_closed_payroll_contract_month'
                    ELSE contract_month.sector_quality END AS sector_quality
        FROM windows period
        JOIN absence ON absence.fecha BETWEEN period.from_date AND period.to_date
        LEFT JOIN employment_contract contract
          ON contract.legacy_company_id = absence.company_id AND contract.legacy_legajo = absence.legajo
        LEFT JOIN contract_month ON contract_month.employment_contract_id = contract.id
          AND contract_month.period_month = date_trunc('month', absence.fecha)::date
      ), numerator AS (
        SELECT window_key, sector_key, sector_label, company_id, sector_code, sector_quality,
               count(*)::int AS absence_events,
               count(DISTINCT employment_contract_id)::int AS affected_contracts
        FROM event_rows
        GROUP BY window_key, sector_key, sector_label, company_id, sector_code, sector_quality
      ), keys AS (
        SELECT window_key, sector_key FROM denominator
        UNION SELECT window_key, sector_key FROM numerator
      )
      SELECT keys.window_key AS window, keys.sector_key AS "sectorKey",
             COALESCE(denominator.sector_label, numerator.sector_label) AS label,
             COALESCE(denominator.company_id, numerator.company_id) AS "companyId",
             COALESCE(denominator.sector_code, numerator.sector_code) AS "sectorCode",
             COALESCE(denominator.sector_quality, numerator.sector_quality) AS quality,
             COALESCE(denominator.contract_months, 0)::int AS "contractMonths",
             COALESCE(numerator.absence_events, 0)::int AS events,
             COALESCE(numerator.affected_contracts, 0)::int AS "affectedContracts"
      FROM keys
      LEFT JOIN denominator USING (window_key, sector_key)
      LEFT JOIN numerator USING (window_key, sector_key)
      ORDER BY keys.window_key, "contractMonths" DESC, label
    `, [payrollPrevious.from, payrollPrevious.to, payrollCurrent.from, payrollCurrent.to])],
    ['quality', () => sql.query(`
      /* management:quality */
      WITH absence AS MATERIALIZED (
        SELECT absence.company_id, absence.legajo, absence.fecha, absence.fecha_hasta
        FROM grh_effective_absences_v1 absence
      ), contract_key AS (
        SELECT DISTINCT contract.legacy_company_id AS company_id, contract.legacy_legajo AS legajo
        FROM employment_contract contract
      ), absence_quality AS (
        SELECT count(*)::int AS absence_rows,
               count(*) FILTER (WHERE absence.fecha < DATE '1990-01-01')::int AS absence_before_coverage,
               count(*) FILTER (WHERE absence.fecha > $1::date)::int AS absence_after_cutoff,
               count(*) FILTER (WHERE absence.fecha_hasta < absence.fecha)::int AS inverted_absence_ranges,
               count(*) FILTER (WHERE contract_key.company_id IS NULL)::int AS unlinked_absences
        FROM absence
        LEFT JOIN contract_key
          ON contract_key.company_id = absence.company_id AND contract_key.legajo = absence.legajo
      ), movement_quality AS (
        SELECT count(*)::int AS movement_rows,
               count(*) FILTER (WHERE movement_type IS NULL)::int AS movements_without_type
        FROM grh_effective_employment_movement_v1
      )
      SELECT (SELECT count(*)::int FROM employment_contract) AS "contracts",
             (SELECT count(DISTINCT person_id)::int FROM employment_contract) AS "personsWithContract",
             (SELECT count(*)::int FROM employment_contract WHERE start_date IS NULL) AS "missingValidStartDate",
             absence_quality.absence_rows AS "absenceRows",
             absence_quality.absence_before_coverage AS "absenceBeforeCoverage",
             absence_quality.absence_after_cutoff AS "absenceAfterCutoff",
             absence_quality.inverted_absence_ranges AS "invertedAbsenceRanges",
             absence_quality.unlinked_absences AS "unlinkedAbsences",
             movement_quality.movement_rows AS "movementRows",
             movement_quality.movements_without_type AS "movementsWithoutType",
             (SELECT max(payroll_date) FROM grh_effective_payroll_run_v1 WHERE closure_status = 'closed') AS "lastClosedPayrollPeriod",
             (SELECT max(payroll_date) FROM grh_effective_payroll_run_v1 WHERE closure_status = 'open') AS "latestOpenPayrollPeriod"
      FROM absence_quality, movement_quality
    `, [cutoff])],
  ];
  const runManagementQuery = async ([name, run]) => {
    const started = managementNow();
    try {
      const rows = await run();
      managementReport({ version: 'management-analytics-phase.v1', query: name, durationMs: managementElapsed(started), rows: Array.isArray(rows) ? rows.length : null, outcome: 'fulfilled' });
      return rows;
    } catch (error) {
      managementReport({ version: 'management-analytics-phase.v1', query: name, durationMs: managementElapsed(started), rows: null, outcome: 'rejected' });
      throw error;
    }
  };
  if (probe !== null) {
    // Read-only diagnostic: one named query, same SQL and parameters as the page, no payload.
    const entry = managementQueries.find(([name]) => name === probe);
    if (!entry) return { status: 400, payload: { ok: false, code: 'MANAGEMENT_PROBE_INVALID', error: 'La consulta de diagnóstico no existe.' } };
    const started = managementNow();
    const rows = await runManagementQuery(entry);
    return { status: 200, payload: { ok: true, probe: { query: probe, durationMs: managementElapsed(started), rows: rows.length, sourceCutoff: cutoff } } };
  }
  const managementResults = sequential ? [] : await Promise.all(managementQueries.map(runManagementQuery));
  if (sequential) for (const entry of managementQueries) managementResults.push(await runManagementQuery(entry));
  const [metricRows, payrollRows, sectorRawRows, [quality = {}]] = managementResults;

  const metrics = new Map(metricRows.map((row) => [row.id, row]));
  const windowById = new Map(metricWindows.map((window) => [window.id, window]));
  const metricFor = (id) => managementMetric(metrics.get(id), windowById.get(id));
  const previousFull = metricFor('previous_full');
  const previousComparable = metricFor('previous_comparable');
  const current = metricFor('current');
  const managementYears = managementYearPairs.map((pair) => ({
    index: pair.index,
    previous: metricFor(pair.previousId),
    current: pair.currentId ? metricFor(pair.currentId) : null,
    currentStatus: pair.currentStatus,
    comparableToCurrent: Boolean(pair.currentId),
  }));
  const calendarYears = calendarWindows.map((window) => ({
    year: window.year,
    ...metricFor(window.id),
    transition: window.transition,
  }));
  const payroll = Object.fromEntries(payrollRows.map((row) => [row.id, {
    range: row.id === 'previous' ? payrollPrevious : payrollCurrent,
    expectedMonths: row.id === 'previous'
      ? managementMonthCount(payrollPrevious.from, payrollPrevious.to)
      : managementMonthCount(payrollCurrent.from, payrollCurrent.to),
    closedMonths: managementNumber(row.closedMonths),
    contractMonths: managementNumber(row.contractMonths),
    averageLiquidated: managementNumber(row.averageLiquidated),
    totalEvents: managementNumber(row.totalEvents),
    alignedEvents: managementNumber(row.alignedEvents),
    excludedEvents: managementNumber(row.excludedEvents),
    affectedAlignedContracts: managementNumber(row.affectedAlignedContracts),
    eventsPer100ContractMonths: managementNumber(row.eventsPer100ContractMonths),
  }]));

  const sectorsByKey = new Map();
  for (const row of sectorRawRows) {
    const key = row.sectorKey;
    const target = sectorsByKey.get(key) || {
      label: row.label,
      companyId: row.companyId,
      sectorCode: row.sectorCode,
      quality: row.quality,
      previousContractMonths: 0,
      currentContractMonths: 0,
      previousEvents: 0,
      currentEvents: 0,
      previousAffectedContracts: 0,
      currentAffectedContracts: 0,
    };
    const prefix = row.window === 'previous' ? 'previous' : 'current';
    target[`${prefix}ContractMonths`] += managementNumber(row.contractMonths);
    target[`${prefix}Events`] += managementNumber(row.events);
    target[`${prefix}AffectedContracts`] += managementNumber(row.affectedContracts);
    sectorsByKey.set(key, target);
  }
  const sectorRows = [...sectorsByKey.values()];
  const literalSectors = managementSectorProjection(sectorRows, 'literal');
  const consolidatedSectors = managementSectorProjection(sectorRows, 'garden_sector_family_v1');
  const gardenSectorRows = sectorRows.filter((row) => String(row.companyId ?? '') === '101'
    && MANAGEMENT_GARDEN_SECTOR_CODES.has(String(row.sectorCode ?? '')));
  const gardenCoverage = {
    previousContractMonths: gardenSectorRows.reduce((sum, row) => sum + row.previousContractMonths, 0),
    currentContractMonths: gardenSectorRows.reduce((sum, row) => sum + row.currentContractMonths, 0),
    sourceLabels: [...new Set(gardenSectorRows.map((row) => row.label))].sort((a, b) => a.localeCompare(b, 'es')),
  };
  const sectorQuality = {
    previousAmbiguousContractMonths: sectorRows
      .filter((row) => row.quality === 'ambiguous')
      .reduce((sum, row) => sum + row.previousContractMonths, 0),
    currentAmbiguousContractMonths: sectorRows
      .filter((row) => row.quality === 'ambiguous')
      .reduce((sum, row) => sum + row.currentContractMonths, 0),
    previousEventsWithoutClosedContractMonth: sectorRows
      .filter((row) => ['unlinked_contract', 'no_closed_payroll_contract_month'].includes(row.quality))
      .reduce((sum, row) => sum + row.previousEvents, 0),
    currentEventsWithoutClosedContractMonth: sectorRows
      .filter((row) => ['unlinked_contract', 'no_closed_payroll_contract_month'].includes(row.quality))
      .reduce((sum, row) => sum + row.currentEvents, 0),
  };
  const previousAligned = payroll.previous?.alignedEvents || 0;
  const currentAligned = payroll.current?.alignedEvents || 0;

  return {
    status: 200,
    payload: {
      ok: true,
      data: {
        periods: { previousFull, previousComparable, current },
        comparison: {
          basis: 'same_elapsed_days',
          elapsedDays: current.elapsedDays,
          changePercent: {
            hires: managementPercent(current.hires, previousComparable.hires),
            exits: managementPercent(current.exits, previousComparable.exits),
            balance: managementPercent(current.balance, previousComparable.balance),
          },
        },
        managementYears,
        calendarYears,
        payrollComparison: {
          basis: 'same_complete_closed_payroll_months',
          unit: 'events_per_100_closed_payroll_contract_months',
          previous: payroll.previous,
          current: payroll.current,
          alignedEventChangePercent: managementPercent(currentAligned, previousAligned),
          rateChangePercent: managementPercent(
            payroll.current?.eventsPer100ContractMonths || 0,
            payroll.previous?.eventsPer100ContractMonths || 0,
          ),
        },
        sectors: {
          literal: literalSectors,
          consolidated: consolidatedSectors,
          mapping: {
            id: 'garden_sector_family_v1',
            label: 'Sectores de jardines',
            status: 'analytical_grouping',
            companyId: 101,
            sourceSectorCodes: [...MANAGEMENT_GARDEN_SECTOR_CODES],
            coverage: gardenCoverage,
            reversible: true,
            warning: 'Agrupa códigos de sector de jardines; no representa a todo el personal asignado a áreas de jardines.',
          },
          quality: sectorQuality,
        },
        budget: managementBudgetProjection(),
      },
      quality: {
        contracts: managementNumber(quality.contracts),
        personsWithContract: managementNumber(quality.personsWithContract),
        missingValidStartDate: managementNumber(quality.missingValidStartDate),
        absenceRows: managementNumber(quality.absenceRows),
        absenceBeforeCoverage: managementNumber(quality.absenceBeforeCoverage),
        absenceAfterCutoff: managementNumber(quality.absenceAfterCutoff),
        invertedAbsenceRanges: managementNumber(quality.invertedAbsenceRanges),
        unlinkedAbsences: managementNumber(quality.unlinkedAbsences),
        movementRows: managementNumber(quality.movementRows),
        movementsWithoutType: managementNumber(quality.movementsWithoutType),
        lastClosedPayrollPeriod: isoDate(quality.lastClosedPayrollPeriod),
        latestOpenPayrollPeriod: isoDate(quality.latestOpenPayrollPeriod),
        reconciliations: {
          equalElapsedDays: previousComparable.elapsedDays === current.elapsedDays,
          periodHiresToCalendar: calendarYears.reduce((sum, row) => sum + row.hires, 0)
            === previousFull.hires + current.hires,
          periodExitsToCalendar: calendarYears.reduce((sum, row) => sum + row.exits, 0)
            === previousFull.exits + current.exits,
          previousSectorContractMonths: literalSectors.reduce((sum, row) => sum + row.previousContractMonths, 0)
            === (payroll.previous?.contractMonths || 0),
          currentSectorContractMonths: literalSectors.reduce((sum, row) => sum + row.currentContractMonths, 0)
            === (payroll.current?.contractMonths || 0),
          previousSectorEvents: literalSectors.reduce((sum, row) => sum + row.previousEvents, 0)
            === (payroll.previous?.totalEvents || 0),
          currentSectorEvents: literalSectors.reduce((sum, row) => sum + row.currentEvents, 0)
            === (payroll.current?.totalEvents || 0),
        },
      },
      meta: {
        authority: 'GRH',
        grain: 'employment_contract (legajo por empresa)',
        sourceCutoff: cutoff,
        loadedAt: source.loadedAt,
        containsPersonalData: false,
        currentPeriodPartial: current.partial,
        monetaryComparisonAvailable: false,
        absenceMetricSemantics: 'Eventos administrativos registrados por 100 contrato-mes liquidados y cerrados; no es tasa de ausentismo, presentismo ni jornadas perdidas.',
        sectorSemantics: 'Sector temporal dominante de la liquidación cerrada del mismo contrato-mes; ambigüedades y eventos sin denominador permanecen visibles.',
      },
    },
  };
}

const DIRECTORY_STATUS = new Set(WORKFORCE_STATUSES);
const DIRECTORY_CROSSWALK = new Set(['all', 'matched', 'ambiguous', 'unmatched', 'rejected']);
const DETAIL_EVENT_LIMIT = 25;
const DETAIL_MOVEMENT_LIMIT = 20;
const EMPLOYEE_PAYROLL_LIMIT = 12;
const EMPLOYEE_PAYROLL_MAX_LIMIT = 24;
const EMPLOYEE_PAYROLL_RECONCILIATION = Object.freeze({
  kind: 'derived_arithmetic_control',
  formula: '993 + 994 + 995 - 996 - 999',
  toleranceAmount: '0.01',
  currency: 'ARS',
  sourceReported: false,
});

function verifiedPayrollTypeMappings(contract) {
  if (contract?.contractVersion !== 'grh-payroll-type-map.v1'
      || contract?.sourceSystem !== 'GRH'
      || contract?.sourceField !== 'TIPO_31'
      || !Array.isArray(contract?.canonicalTypes)
      || !Array.isArray(contract?.verifiedMappings)) {
    return Object.freeze({ canonicalTypes: new Set(), sourceMappings: new Map() });
  }
  const canonicalTypes = new Set(contract.canonicalTypes.map((value) => String(value || '').trim()));
  const sourceMappings = new Map();
  for (const mapping of contract.verifiedMappings) {
    const sourceCode = String(mapping?.sourceCode || '').trim().toUpperCase();
    const canonicalType = String(mapping?.canonicalType || '').trim();
    if (!sourceCode || !canonicalTypes.has(canonicalType) || sourceMappings.has(sourceCode)) {
      return Object.freeze({ canonicalTypes: new Set(), sourceMappings: new Map() });
    }
    sourceMappings.set(sourceCode, canonicalType);
  }
  return Object.freeze({ canonicalTypes, sourceMappings });
}

const EMPLOYEE_PAYROLL_TYPE_CONTRACT = verifiedPayrollTypeMappings(payrollTypeContract);

function employeePayrollCanonicalType(value) {
  const normalized = String(value || '').trim();
  if (!normalized) return null;
  if (EMPLOYEE_PAYROLL_TYPE_CONTRACT.canonicalTypes.has(normalized)) return normalized;
  return EMPLOYEE_PAYROLL_TYPE_CONTRACT.sourceMappings.get(normalized.toUpperCase()) ?? null;
}

function boundedQueryValue(req, name, maximum = 160) {
  return queryValue(req, name).trim().slice(0, maximum);
}

function strictPositiveQueryInteger(req, name, fallback, maximum) {
  const raw = queryValue(req, name).trim();
  if (!raw) return fallback;
  if (!/^[1-9][0-9]*$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed <= maximum ? parsed : null;
}

function payrollMoney(value) {
  if (value === null || value === undefined || value === '') return null;
  const match = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(String(value).trim());
  if (!match) return null;
  const sign = match[1] === '-' && (match[2] !== '0' || /[1-9]/.test(match[3] || '')) ? '-' : '';
  return `${sign}${BigInt(match[2])}.${String(match[3] || '').padEnd(2, '0')}`;
}

function payrollDecimal(value) {
  if (value === null || value === undefined || value === '') return null;
  const raw = String(value).trim();
  return /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(raw) ? raw : null;
}

function payrollCents(value) {
  const normalized = payrollMoney(value);
  if (normalized === null) return null;
  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [integer, fraction] = unsigned.split('.');
  const cents = (BigInt(integer) * 100n) + BigInt(fraction);
  return negative ? -cents : cents;
}

function payrollReconciliation(row) {
  const values = [
    row.subjectEarnings,
    row.nonSubjectEarnings,
    row.familyAllowance,
    row.employeeWithholdings,
    row.netPayable,
  ].map(payrollCents);
  if (values.some((value) => value === null)) {
    return { status: 'not_available', difference: null };
  }
  const difference = values[0] + values[1] + values[2] - values[3] - values[4];
  const magnitude = difference < 0n ? -difference : difference;
  return {
    status: magnitude <= 1n ? 'matched' : 'mismatch',
    difference: payrollMoneyFromCents(difference),
  };
}

function employeePayrollStatus(closureStatus, reconciliationStatus) {
  if (closureStatus === 'open') return 'open';
  if (closureStatus !== 'closed') return 'uncertified';
  if (reconciliationStatus === 'matched') return 'closed_reconciled';
  if (reconciliationStatus === 'mismatch') return 'closed_mismatch';
  return 'closed_not_reconciled';
}

function payrollMoneyFromCents(cents) {
  const negative = cents < 0n;
  const magnitude = negative ? -cents : cents;
  return `${negative ? '-' : ''}${magnitude / 100n}.${String(magnitude % 100n).padStart(2, '0')}`;
}

function mixedStatusCanaryEnabled(env, before, principal) {
  // Explicit single managed tenant only. No frontend switch and no default when the tenant pin is absent.
  const tenant=env.MUNICONTROL_MIXED_DIRECTORY_STATUS_TENANT_ID;
  return env.MUNICONTROL_MIXED_DIRECTORY_STATUS_BATCH==='1'
    && typeof tenant==='string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(tenant)
    && tenant===before?.scope?.tenantId && tenant===principal?.tenant?.id && principal.tenant.source==='membership'
    && typeof before.scope.membershipId==='string' && before.scope.membershipId===principal.tenant.membershipId;
}

function directoryBaseSql(sourceBound = false, nativeBound = false, lifecycleBound = false, currentNativeRead = false, searchSql = '', mixedStatusBatch = false) {
  return `
    WITH directory_employees AS MATERIALIZED (
      SELECT company_id, legajo, nombre, sector, categoria, convenio, cargo
      FROM grh_effective_employees_v1
    ), ${mixedStatusBatch ? `mixed_native_ids AS MATERIALIZED (
      SELECT ARRAY(SELECT c.id FROM employment_contract c JOIN person_identity i ON i.id=c.person_id
        WHERE c.tenant_id=$3::uuid AND c.legacy_company_id=$2::bigint AND c.source_system='MUNICONTROL'
        ORDER BY c.id LIMIT 2049) AS ids
    ), mixed_native_work AS MATERIALIZED (
      SELECT ids FROM mixed_native_ids WHERE cardinality(ids) BETWEEN 1 AND 2048
    ), mixed_native_status AS MATERIALIZED (
      SELECT s.contract_id,s.administrative_status FROM mixed_native_work w
      CROSS JOIN LATERAL public.native_employee_mixed_status_by_ids_v1($4::jsonb,w.ids) s
    ), ` : ''}${searchSql ? `search_contracts AS MATERIALIZED (
      -- Search fast path: the expensive per-contract projections run only for the contracts whose
      -- name, legajo, DNI or CUIL match (the same expressions the directory exposes).
      SELECT contract.id FROM employment_contract contract
      JOIN person_identity identity ON identity.id = contract.person_id
      LEFT JOIN directory_employees employee ON employee.company_id = contract.legacy_company_id
       AND employee.legajo = contract.legacy_legajo AND contract.source_system = 'GRH'
      WHERE ${searchSql}
    ), ` : ''}directory AS MATERIALIZED (
      SELECT contract.id AS "contractId",
             contract.person_id AS "canonicalPersonId",
             contract.legacy_company_id AS "companyId",
             contract.legacy_legajo AS legajo,
             contract.source_system AS "recordOrigin",
             CASE WHEN contract.source_system='MUNICONTROL' THEN contract.jurisdiction_code ELSE NULL END AS "jurisdictionCode",
             COALESCE(identity.full_name, employee.nombre) AS nombre,
             identity.dni,
             identity.cuil,
             identity.sex_code AS sexo,
             identity.data_quality_score AS "identityQualityScore",
             identity.identity_state AS "identityState",
             contract.start_date AS "fechaIngreso",
             contract.end_date AS "fechaEgreso",
             contract.status AS "contractStatus",
             contract.source_system AS "sourceSystem", contract.source_batch_id AS "sourceBatchId",
             source_batch.source_cutoff AS "sourceCutoff",
             CASE WHEN contract.status IN ('inactive','state_error') THEN contract.status WHEN contract.source_system='MUNICONTROL' THEN ${lifecycleBound ? "lifecycle.data->>'status'" : "CASE WHEN contract.start_date>(CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Mendoza')::date THEN 'pending_start' ELSE contract.status END"}
                  ELSE latest_status.administrative_status END AS "administrativeStatus",
             latest_status.payroll_status AS "payrollStatus",
             latest_status.snapshot_date AS "statusSnapshotDate",
             COALESCE(
               CASE WHEN contract.source_system='MUNICONTROL' THEN 'alta_nativa_sin_liquidar' WHEN contract.status='state_error' THEN 'estado_contrato_inconsistente' ELSE control.estado_control END,
               CASE WHEN latest_status.administrative_status = 'inactive'
                    THEN 'inactivo_administrativo' ELSE 'sin_clasificar' END
             ) AS "controlState",
             (contract.source_system='MUNICONTROL' AND ${lifecycleBound ? "lifecycle.data->>'status'='active'" : "contract.status='active' AND contract.start_date<=(CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Mendoza')::date"}) OR (contract.source_system<>'MUNICONTROL' AND COALESCE(contract.status = 'active' AND latest_status.administrative_status IN (
               'active', 'suspended', 'leave_without_pay', 'pending_termination'
             ), false)) AS activo,
             COALESCE(latest_status.payroll_status IN ('liquidated', 'preliquidated'), false)
               AS liquidable,
             COALESCE(
               NULLIF(btrim(contract.source_payload #>> '{employment,organizationName}'), ''),
               latest_assignment.department_name
             ) AS organizacion,
             COALESCE(
               NULLIF(btrim(contract.source_payload #>> '{employment,sectorName}'), ''),
               employee.sector,
               latest_assignment.area_name
             ) AS sector,
             COALESCE(
               NULLIF(btrim(contract.source_payload #>> '{employment,categoryName}'), ''),
               employee.categoria,
               latest_assignment.category_name
             ) AS categoria,
             COALESCE(
               NULLIF(btrim(contract.source_payload #>> '{employment,agreementName}'), ''),
               employee.convenio,
               latest_assignment.agreement_name
             ) AS convenio,
             COALESCE(
               NULLIF(btrim(contract.source_payload #>> '{employment,cargoName}'), ''),
               employee.cargo,
               latest_assignment.role_name
             ) AS cargo,
             COALESCE(crosswalk.match_status, 'not_loaded') AS "crosswalkStatus",
             crosswalk.match_method AS "crosswalkMethod",
             crosswalk.confidence AS "crosswalkConfidence"
      FROM employment_contract contract
      JOIN person_identity identity ON identity.id = contract.person_id
      ${mixedStatusBatch ? `LEFT JOIN mixed_native_status mx ON mx.contract_id=contract.id
      LEFT JOIN LATERAL (SELECT CASE WHEN mx.contract_id IS NOT NULL
         THEN jsonb_build_object('status',mx.administrative_status)
         ELSE public.native_employee_read_projection_v1($4::jsonb,contract.id)->'contract' END AS data
        WHERE contract.source_system='MUNICONTROL' AND contract.tenant_id=$3::uuid AND contract.legacy_company_id=$2::bigint) lifecycle ON true` :
      lifecycleBound ? "LEFT JOIN LATERAL (SELECT "+(currentNativeRead?"public.native_employee_read_projection_v1($4::jsonb,contract.id)->'contract'":"public.native_employment_lifecycle_projection_v1($4::jsonb,contract.id)")+" AS data WHERE contract.source_system='MUNICONTROL' AND contract.tenant_id=$3::uuid AND contract.legacy_company_id=$2::bigint) lifecycle ON true" : ''}
      LEFT JOIN source_import_batch source_batch ON source_batch.id = contract.source_batch_id
      LEFT JOIN directory_employees employee
        ON employee.company_id = contract.legacy_company_id
       AND employee.legajo = contract.legacy_legajo
       AND contract.source_system = 'GRH'
      LEFT JOIN vw_empleado_actual control ON control.employment_contract_id = contract.id
      LEFT JOIN crosswalk_persona crosswalk
        ON crosswalk.person_id = identity.id
       AND crosswalk.valid_to IS NULL
      LEFT JOIN LATERAL (
        SELECT snapshot.snapshot_date,
               snapshot.administrative_status,
               snapshot.payroll_status
        FROM employment_status_snapshot snapshot
        WHERE snapshot.employment_contract_id = contract.id
          AND snapshot.source_batch_id = contract.source_batch_id
          AND snapshot.source_system = contract.source_system
        ORDER BY snapshot.snapshot_date DESC
        LIMIT 1
      ) latest_status ON true
      LEFT JOIN LATERAL (
        SELECT assignment.department_name,
               assignment.area_name,
               assignment.category_name,
               assignment.agreement_name,
               assignment.role_name
        FROM payroll_snapshot_assignment assignment
        WHERE assignment.employment_contract_id = contract.id
          AND assignment.source_batch_id = contract.source_batch_id
          AND assignment.source_system = contract.source_system
        ORDER BY assignment.snapshot_date DESC
        LIMIT 1
      ) latest_assignment ON true
      WHERE ${searchSql ? 'contract.id IN (SELECT id FROM search_contracts) AND (' : ''}(contract.source_system='GRH' AND source_batch.source_system='GRH'
        AND source_batch.validation_state='published' AND source_batch.legacy_import_run_id IS NOT NULL
        ${sourceBound ? 'AND source_batch.source_database=$1::text AND contract.legacy_company_id=$2::bigint' : ''})
        ${nativeBound ? "OR (contract.source_system='MUNICONTROL' AND contract.tenant_id=$3::uuid AND contract.legacy_company_id=$2::bigint)" : ''}${searchSql ? ')' : ''}
    )
  `;
}

export async function employees(sql, req, binding = null, options = {}) {
  if(options.nativeOnly&&!binding?.lifecycleContext)throw new NativeEmployeeReadError('SCOPE_CHANGED',409);
  const view = req.query?.view;
  const picker = view === 'novelty-selector';
  if (view !== undefined) {
    try {
      if (!picker) throw Error('Vista de directorio no válida.');
      assertEmployeePickerRequest(req.query, binding);
    } catch (error) {
      return {status:400,payload:{ok:false,code:'DIRECTORY_PICKER_INVALID',error:error.message}};
    }
  }
  const page = positiveInteger(queryValue(req, 'page', '1'), 1, 100000);
  const limit = positiveInteger(queryValue(req, 'limit', '25'), 25, 100);
  const search = boundedQueryValue(req, 'search', 100);
  const sector = boundedQueryValue(req, 'sector');
  const organization = boundedQueryValue(req, 'organization');
  const agreement = boundedQueryValue(req, 'agreement');
  const includeFacets = queryValue(req, 'includeFacets', '1') !== '0';
  // The screen keeps the source-wide totals of its first load; a search then skips them (fast path).
  const includeScope = queryValue(req, 'includeScope', '1') !== '0';
  const requestedStatus = boundedQueryValue(req, 'status', 32).toLowerCase() || DEFAULT_WORKFORCE_STATUS;
  const status = requestedStatus === 'active' ? 'administrative_active' : requestedStatus;
  if(options.nativeOnly&&['liquidable','gap','last_closed'].includes(status)){
    // Sin cierre mensual propio no hay cohorte: se dice qué falta en vez de devolver una lista vacía (que se leería como 0).
    const closeRows=await sql.query('SELECT public.own_source_last_close_v1($1::jsonb) AS result',[JSON.stringify(binding.lifecycleContext)]);
    if(!(Array.isArray(closeRows)?closeRows:closeRows?.rows)?.[0]?.result)return {status:422,payload:{ok:false,code:'NATIVE_DIRECTORY_OWN_CLOSE_MISSING',error:'Sin datos propios todavía: cerrá una liquidación mensual propia (Liquidaciones → Cierre) para saber quién es liquidable, la brecha y el último cierre.'}};
  }
  const crosswalk = boundedQueryValue(req, 'crosswalk', 32).toLowerCase() || 'all';
  if (!DIRECTORY_STATUS.has(requestedStatus)) {
    return { status: 400, payload: { ok: false, code: 'DIRECTORY_STATUS_INVALID', error: 'Filtro de estado inválido' } };
  }
  if (!DIRECTORY_CROSSWALK.has(crosswalk)) {
    return { status: 400, payload: { ok: false, code: 'DIRECTORY_CROSSWALK_INVALID', error: 'Filtro de integración inválido' } };
  }

  const conditions = [];
  const nativeBound = Boolean(binding?.tenantId);
  const sourceValues = binding ? [binding.database, binding.companyId, ...(nativeBound ? [binding.tenantId] : []), ...(binding.lifecycleContext ? [JSON.stringify(binding.lifecycleContext)] : [])] : [];
  const values = [...sourceValues];
  const parameter = (value) => {
    values.push(value);
    return `$${values.length}`;
  };
  let searchSql = '';
  if (search) {
    const term = parameter(`%${picker ? escapePickerLike(search) : search}%`);
    const nameTokens = [...new Set(search.split(/\s+/).map((token) => token.trim()).filter(Boolean))]
      .slice(0, 8);
    const tokens = nameTokens.map((token) => parameter(`%${picker ? escapePickerLike(token) : token}%`));
    const predicate = (col) => `(
      ${col.nombre} ILIKE ${term}
      OR ${col.legajo} ILIKE ${term}
      ${picker ? '' : `OR ${col.dni} ILIKE ${term} OR ${col.cuil} ILIKE ${term}`}
      ${tokens.length ? ` OR (${tokens.map((t) => `translate(lower(${col.nombre}), 'áéíóúüñ', 'aeiouun') LIKE translate(lower(${t}), 'áéíóúüñ', 'aeiouun')`).join(' AND ')})` : ''}
    )`;
    conditions.push(predicate({ nombre: 'directory.nombre', legajo: 'directory.legajo', dni: 'directory.dni', cuil: 'directory.cuil' }));
    // The picker never shows totals, so it always takes the fast path; the directory does once it holds its totals.
    if ((picker || !includeScope) && !includeFacets && !options.nativeOnly && status !== 'multiple_active') searchSql = predicate({ nombre: 'COALESCE(identity.full_name, employee.nombre)', legajo: 'contract.legacy_legajo', dni: 'identity.dni', cuil: 'identity.cuil' });
  }
  if (sector) conditions.push(`COALESCE(directory.sector, 'Sin sector informado') = ${parameter(sector)}`);
  if (organization) conditions.push(`COALESCE(directory.organizacion, 'Sin organización informada') = ${parameter(organization)}`);
  if (agreement) conditions.push(`COALESCE(directory.convenio, 'Sin convenio informado') = ${parameter(agreement)}`);
  if (status === 'administrative_active') conditions.push('directory.activo IS TRUE');
  if (status === 'liquidable') conditions.push('directory.liquidable IS TRUE');
  if (status === 'gap') conditions.push('directory.activo IS TRUE AND directory.liquidable IS NOT TRUE');
  if (status === 'multiple_active') conditions.push('directory.activo IS TRUE AND directory."canonicalPersonId" IN (SELECT * FROM multiple_active_people)');
  if (status === 'last_closed') conditions.push('directory."contractId" IN (SELECT employment_contract_id FROM closed_contracts)');
  if (status === 'inactive') conditions.push("directory.\"administrativeStatus\" = 'inactive'");
  if (status === 'state_error') conditions.push("directory.\"administrativeStatus\" = 'state_error'");
  if (status === 'unknown') conditions.push("(directory.\"administrativeStatus\" IS NULL OR directory.\"administrativeStatus\" = 'unknown')");
  if (crosswalk !== 'all') conditions.push(`directory."crosswalkStatus" = ${parameter(crosswalk)}`);
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  // Only the ordinary full mixed opening. Search, picker and diagnostics keep their deployed SQL.
  const mixedStatusBatch = options.mixedStatusBatch === true && options.currentNativeRead === true && !options.nativeOnly
    && Boolean(binding?.lifecycleContext && binding?.tenantId) && !picker && !search && !sector && !organization && !agreement
    && status === 'administrative_active' && crosswalk === 'all' && includeFacets && includeScope && page === 1 && limit === 25;
  const baseSql = options.nativeOnly?nativeDirectorySql():operationalDirectorySql(directoryBaseSql(Boolean(binding),nativeBound,Boolean(binding?.lifecycleContext),Boolean(options.currentNativeRead),searchSql,mixedStatusBatch));
  const dataValues = [...values, limit, (page - 1) * limit];

  const pageOrder = `CASE
    WHEN activo AND liquidable THEN 0 WHEN activo THEN 1
    WHEN "administrativeStatus" = 'inactive' THEN 2 ELSE 3 END,
    nombre NULLS LAST, "companyId", legajo`;
  const facet = (field, emptyLabel) => includeFacets
    ? `(SELECT COALESCE(jsonb_agg(facet ORDER BY value), '[]'::jsonb)
         FROM (SELECT COALESCE(${field}, '${emptyLabel}') AS value, count(*)::int AS count
               FROM directory GROUP BY 1) facet)`
    : `'[]'::jsonb`;
  // One source reconstruction serves the page, total, source-wide cohorts and
  // facets. Keep page columns typed: JSON conversion would change PostgreSQL
  // dates/numerics as parsed by the existing Neon adapter.
  const directoryQuery = base => `
    ${base}, filtered_directory AS MATERIALIZED (
      SELECT * FROM directory ${where}
    ), directory_count AS (
      SELECT count(*)::int AS total FROM filtered_directory
    ), directory_scope AS (
      ${searchSql ? `SELECT min(batch.source_cutoff) AS "sourceCutoffFrom", max(batch.source_cutoff) AS "sourceCutoffTo"
        FROM employment_contract contract JOIN source_import_batch batch ON batch.id = contract.source_batch_id
        WHERE contract.source_system='GRH' AND batch.source_system='GRH' AND batch.validation_state='published'
          AND batch.legacy_import_run_id IS NOT NULL${binding ? ' AND batch.source_database=$1::text AND contract.legacy_company_id=$2::bigint' : ''}` : operationalScopeSelectSql('')}
    ), directory_page AS (
      SELECT ${picker ? '"contractId", legajo, nombre, sector, convenio, activo, "statusSnapshotDate", "recordOrigin"' : '*'},
             row_number() OVER (ORDER BY ${pageOrder}) AS "__pageOrder"
      FROM filtered_directory
      ORDER BY ${pageOrder}
      LIMIT $${dataValues.length - 1} OFFSET $${dataValues.length}
    ), directory_facets AS (
      SELECT ${facet('sector', 'Sin sector informado')} AS sectors,
             ${facet('organizacion', 'Sin organización informada')} AS organizations,
             ${facet('convenio', 'Sin convenio informado')} AS agreements
    )
    SELECT directory_count.total AS "__total", to_jsonb(directory_scope) AS "__scope",
           directory_scope."sourceCutoffFrom" AS "__sourceCutoffFrom",
           directory_scope."sourceCutoffTo" AS "__sourceCutoffTo",
           directory_facets.sectors AS "__sectors", directory_facets.organizations AS "__organizations",
           directory_facets.agreements AS "__agreements", directory_page.*
    FROM directory_count CROSS JOIN directory_scope CROSS JOIN directory_facets
    LEFT JOIN directory_page ON true
    ORDER BY directory_page."__pageOrder" NULLS LAST
  `;
  // 315: el padrón propio toma «liquidable» y «último cierre» del último cierre propio (own_source_last_close_v1). Si la
  // migración todavía no está instalada, el padrón se sigue leyendo, sin cierre propio (nadie figura como liquidable).
  let rows;
  try { rows = await sql.query(directoryQuery(baseSql), dataValues); }
  catch (error) {
    const message = String(error?.message ?? '');
    if (!options.nativeOnly || !/\bown_source_last_close_v1\b/.test(message) || !(error?.code === '42883' || /\bdoes not exist\b/.test(message))) throw error;
    rows = await sql.query(directoryQuery(nativeDirectorySql({ownClose: false})), dataValues);
  }
  const metadata = rows[0];
  if (!metadata || !metadata.__scope || !Array.isArray(metadata.__sectors)
      || !Array.isArray(metadata.__organizations) || !Array.isArray(metadata.__agreements)) {
    throw Object.assign(new Error('DIRECTORY_RESULT_INVALID'), { code: 'DIRECTORY_RESULT_INVALID' });
  }
  const scope = { ...metadata.__scope, sourceCutoffFrom: metadata.__sourceCutoffFrom,
    sourceCutoffTo: metadata.__sourceCutoffTo };
  const { __sectors: sectors, __organizations: organizations, __agreements: agreements } = metadata;
  const data = rows.filter((row) => row.contractId !== null).map(({
    __total, __scope, __sourceCutoffFrom, __sourceCutoffTo,
    __sectors, __organizations, __agreements, __pageOrder, ...row
  }) => row);
  const total = Number(metadata.__total || 0);
  if (picker) {
    let payload;
    try {
      // The existing municipal picker contract preserves opaque identifiers.
      // Validate the complete page and its origin before exposing any row.
      if(options.nativeOnly&&data.some(row=>row.recordOrigin!=='MUNICONTROL'))throw Error('NATIVE_DIRECTORY_SELECTOR_ORIGIN');
      payload=employeePickerPayload(data,{page,limit,total,pages:Math.max(1,Math.ceil(total/limit))},scope);
    } catch(error) {
      if(!options.nativeOnly)throw error;
      return {status:422,payload:{ok:false,code:'NATIVE_DIRECTORY_SELECTOR_UNSUPPORTED',error:'No se pudo verificar la selección completa del padrón propio. Consultá el padrón y revisá sus registros; no se omitieron filas ni se alteraron legajos.'}};
    }
    return {status:200,payload,...(options.nativeOnly?{currentCensusTotal:Number(scope.totalContracts)}:{})};
  }
  return {
    status: 200,
    payload: {
      ok: true,
      data: data.map(({sourceSystem, sourceBatchId, sourceCutoff, ...row}) => row),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      ...(searchSql ? { operational: null, scope: null, scopeOmitted: true } : {
      operational: {...operationalScopeFromRow(scope, status),...(options.nativeOnly?(scope?.lastClosedMonth?{countsScope:'authenticated_native_directory',payrollSource:'own_close',payrollSourceLabel:'Fuente: MuniControl (cierres propios)'}:{countsScope:'authenticated_native_directory',payrollSource:null,payrollIncluded:null,activeOutsidePayroll:null,lastClosedContracts:null,lastClosedMonth:null}):{})},
      scope: {
        grain: 'employment_contract',
        authority: options.nativeOnly?'MUNICONTROL':nativeBound ? 'GRH_AND_MUNICONTROL' : 'GRH',
        personasRole: 'auxiliary_identity_and_territory_only',
        totalContracts: Number(scope?.totalContracts || 0),
        totalPeople: Number(scope?.totalPeople || 0),
        matched: Number(scope?.matched || 0),
        ambiguous: Number(scope?.ambiguous || 0),
        unmatched: Number(scope?.unmatched || 0)
      },
      }),
      facets: { sectors, organizations, agreements }
    }
  };
}

export async function employeePayroll(sql, req, identityPrincipal, tenantSession) {
  const contractId = boundedQueryValue(req, 'contractId', 64);
  const yearText = boundedQueryValue(req, 'year', 4);
  const page = strictPositiveQueryInteger(req, 'page', 1, 10000);
  const limit = strictPositiveQueryInteger(
    req,
    'limit',
    EMPLOYEE_PAYROLL_LIMIT,
    EMPLOYEE_PAYROLL_MAX_LIMIT,
  );
  if (!contractId) {
    return {
      status: 400,
      payload: {
        ok: false,
        code: 'EMPLOYEE_PAYROLL_CONTRACT_REQUIRED',
        error: 'Seleccioná una ficha válida para consultar sus liquidaciones.',
      },
    };
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contractId)) {
    return {
      status: 400,
      payload: {
        ok: false,
        code: 'EMPLOYEE_PAYROLL_CONTRACT_INVALID',
        error: 'La ficha seleccionada no tiene un identificador válido.',
      },
    };
  }
  if (yearText && !/^(?:19\d{2}|20\d{2}|2100)$/.test(yearText)) {
    return {
      status: 400,
      payload: {
        ok: false,
        code: 'EMPLOYEE_PAYROLL_YEAR_INVALID',
        error: 'El año solicitado no es válido.',
      },
    };
  }
  if (page === null || limit === null) {
    return {
      status: 400,
      payload: {
        ok: false,
        code: 'EMPLOYEE_PAYROLL_PAGE_INVALID',
        error: 'La paginación solicitada no es válida.',
      },
    };
  }

  const actorEmail = String(identityPrincipal?.user?.email || '').trim().toLowerCase();
  const tenantId = String(identityPrincipal?.tenant?.id || '').trim().toLowerCase();
  const membershipId = String(identityPrincipal?.tenant?.membershipId || '').trim().toLowerCase();
  const sessionId = String(tenantSession?.id || '').trim().toLowerCase();
  const sessionEmail = String(tenantSession?.email || '').trim().toLowerCase();
  const sessionVersion = Number(tenantSession?.version);
  const releaseSha = String(tenantSession?.releaseSha || '').trim().toLowerCase();
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!actorEmail || actorEmail !== sessionEmail
      || identityPrincipal?.tenant?.source !== 'membership'
      || !uuidPattern.test(tenantId) || !uuidPattern.test(membershipId)
      || !uuidPattern.test(sessionId)
      || !Number.isSafeInteger(sessionVersion) || sessionVersion < 1
      || !/^[a-f0-9]{40}$/.test(releaseSha)) {
    return {
      status: 401,
      payload: {
        ok: false,
        code: 'EMPLOYEE_PAYROLL_SESSION_INVALID',
        error: 'La sesión para consultar liquidaciones ya no es válida.',
      },
    };
  }

  const year = yearText ? Number(yearText) : null;
  const [facadeRow] = await sql.query(`
    SELECT employee_payroll_history_v1(
      $1, $2::uuid, $3::integer, $4, $5::uuid, $6::uuid,
      $7::uuid, $8::integer, $9::integer, $10::integer
    ) AS result
  `, [
    actorEmail, sessionId, sessionVersion, releaseSha, tenantId, membershipId,
    contractId, year, page, limit,
  ]);
  const envelope = facadeRow?.result;
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)
      || typeof envelope.found !== 'boolean' || !Array.isArray(envelope.items)
      || envelope.page !== page || envelope.limit !== limit || envelope.year !== year
      || !Number.isSafeInteger(envelope.total) || envelope.total < 0
      || envelope.items.length > limit) {
    const error = new Error('employee_payroll_history_v1 devolvió un contrato inválido');
    error.code = 'EMPLOYEE_PAYROLL_CONTRACT_DRIFT';
    throw error;
  }
  if (!envelope.found) {
    return {
      status: 404,
      payload: {
        ok: false,
        code: 'EMPLOYEE_PAYROLL_NOT_FOUND',
        error: 'No encontramos la ficha seleccionada.',
      },
    };
  }

  const items = envelope.items.map((row) => {
    const monetary = {
      subjectEarnings: payrollMoney(row.subjectEarnings),
      nonSubjectEarnings: payrollMoney(row.nonSubjectEarnings),
      familyAllowance: payrollMoney(row.familyAllowance),
      employeeWithholdings: payrollMoney(row.employeeWithholdings),
      net: payrollMoney(row.net),
      netPayable: payrollMoney(row.netPayable),
      employerContributions: payrollMoney(row.employerContributions),
    };
    const reconciliation = payrollReconciliation(monetary);
    return {
      payrollDate: row.payrollDate ?? null,
      sourcePeriod: Number.isSafeInteger(Number(row.sourcePeriod)) ? Number(row.sourcePeriod) : null,
      sourceMonth: Number.isSafeInteger(Number(row.sourceMonth)) ? Number(row.sourceMonth) : null,
      payrollType: String(row.payrollType || '').trim() || 'unknown',
      canonicalPayrollType: employeePayrollCanonicalType(row.payrollType),
      closureStatus: String(row.closureStatus || '').trim() || 'unknown',
      presentationStatus: employeePayrollStatus(row.closureStatus, reconciliation.status),
      itemCount: Number.isSafeInteger(Number(row.itemCount)) ? Number(row.itemCount) : null,
      distinctConcepts: Number.isSafeInteger(Number(row.distinctConcepts))
        ? Number(row.distinctConcepts) : null,
      quantity: payrollDecimal(row.quantity),
      ...monetary,
      reconciliation,
      sourceCutoff: row.sourceCutoff ?? null,
    };
  });
  const total = envelope.total;
  return {
    status: 200,
    payload: {
      ok: true,
      data: { items },
      meta: {
        authority: 'GRH',
        grain: 'employment_contract_payroll_month',
        monetaryBasis: 'ARS nominal',
        monetaryValuesRepresentation: 'decimal_string_2_places',
        nominalContext: true,
        containsDirectIdentifiers: false,
        isOfficialReceipt: false,
        reconciliation: EMPLOYEE_PAYROLL_RECONCILIATION,
        year,
        pagination: {
          page,
          limit,
          total,
          pages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    },
  };
}

function safeJsonObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function assertionValue(assertions, sourceSystem, attributeName) {
  return assertions.find((row) => row.sourceSystem === sourceSystem && row.attributeName === attributeName)?.rawValue ?? null;
}

export async function employee(sql, req, tenantId = null, options = {}) {
  const contractId = boundedQueryValue(req, 'contractId', 64);
  const legajo = boundedQueryValue(req, 'legajo', 64);
  const companyId = boundedQueryValue(req, 'companyId', 32);
  const recordYearText = boundedQueryValue(req, 'recordYear', 4);
  if (!contractId && !legajo) {
    return { status: 400, payload: { ok: false, code: 'EMPLOYEE_IDENTIFIER_REQUIRED', error: 'Identificador de ficha requerido' } };
  }
  if (contractId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contractId)) {
    return { status: 400, payload: { ok: false, code: 'CONTRACT_ID_INVALID', error: 'Identificador de contrato inválido' } };
  }
  if (companyId && !/^-?\d+$/.test(companyId)) {
    return { status: 400, payload: { ok: false, code: 'COMPANY_ID_INVALID', error: 'Identificador de empresa inválido' } };
  }
  if (recordYearText && !/^(?:19\d{2}|20\d{2}|2100)$/.test(recordYearText)) {
    return { status: 400, payload: { ok: false, code: 'EMPLOYEE_RECORD_YEAR_INVALID', error: 'Año de registros inválido' } };
  }
  const recordYear = recordYearText ? Number(recordYearText) : null;
  const companyIdNumber = companyId ? Number(companyId) : null;
  if (companyId && !Number.isSafeInteger(companyIdNumber)) {
    return { status: 400, payload: { ok: false, code: 'COMPANY_ID_INVALID', error: 'Identificador de empresa inválido' } };
  }
  const identifierSql = contractId
    ? { clause: 'contract.id = $1::uuid', values: [contractId] }
    : {
        clause: `contract.legacy_legajo = $1 ${companyId ? 'AND contract.legacy_company_id = $2' : ''}`,
        values: companyId ? [legajo, companyIdNumber] : [legajo]
      };
  const nativeScope = tenantId ? `OR (contract.source_system='MUNICONTROL' AND contract.tenant_id=$${identifierSql.values.length+1}::uuid)` : '';
  const detailValues = [...identifierSql.values,...(tenantId ? [tenantId] : [])];
  const rows = await sql.query(`
    SELECT contract.id AS "contractId",
           encode(sha256(convert_to((to_jsonb(contract)-ARRAY['created_at','updated_at'])::text,'UTF8')),'hex') AS "__contractReadVersion",
           encode(sha256(convert_to((to_jsonb(identity)-ARRAY['created_at','updated_at'])::text,'UTF8')),'hex') AS "__identityReadVersion",
           contract.person_id AS "canonicalPersonId",
           contract.legacy_company_id AS "companyId",
           contract.legacy_legajo AS legajo,
             contract.source_system AS "recordOrigin",
             CASE WHEN contract.source_system='MUNICONTROL' THEN contract.jurisdiction_code ELSE NULL END AS "jurisdictionCode",
           contract.source_batch_id AS "contractSourceBatchId",
           contract.start_date AS "fechaIngreso",
           contract.end_date AS "fechaEgreso",
           contract.status AS "contractStatus",
           contract.status_explanation AS "contractStatusExplanation",
           contract.agreement_code AS "convenioCode",
           contract.category_code AS "categoriaCode",
           contract.organization_unit_source_id AS "organizationSourceId",
           contract.position_source_id AS "cargoCode",
           contract.sector_source_id AS "sectorCode",
           contract.source_payload AS "rawFields",
           identity.full_name AS nombre,
           identity.sex_code AS sexo,
           identity.birth_date AS "fechaNacimiento",
           identity.dni,
           identity.cuil,
           identity.data_quality_score AS "identityQualityScore",
           identity.identity_state AS "identityState",
           employee.person_id AS "grhPersonId",
           employee.telefono,
           employee.email,
           employee.domicilio,
           employee.localidad,
           employee.sector,
           employee.categoria,
           employee.convenio,
           employee.cargo,
           employee.gremio,
           employee.lugar_trabajo AS "lugarTrabajo",
           employee.profesion,
           employee.source_payload AS "legacyRawFields",
           latest_status.snapshot_date AS "statusSnapshotDate",
           CASE WHEN contract.status IN ('inactive','state_error') THEN contract.status WHEN contract.source_system='MUNICONTROL' THEN CASE WHEN contract.start_date>(CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Mendoza')::date THEN 'pending_start' ELSE contract.status END ELSE latest_status.administrative_status END AS "administrativeStatus",
           latest_status.payroll_status AS "payrollStatus",
           latest_status.discrepancy_reason_code AS "discrepancyReasonCode",
           latest_status.discrepancy_explanation AS "discrepancyExplanation",
           payroll_run.closure_status AS "payrollClosureStatus",
           CASE WHEN contract.source_system='MUNICONTROL' THEN 'alta_nativa_sin_liquidar' WHEN contract.status='state_error' THEN 'estado_contrato_inconsistente' ELSE control.estado_control END AS "controlState",
           (contract.source_system='MUNICONTROL' AND contract.status='active' AND contract.start_date<=(CURRENT_TIMESTAMP AT TIME ZONE 'America/Argentina/Mendoza')::date) OR COALESCE(contract.status='active' AND latest_status.administrative_status IN (
             'active', 'suspended', 'leave_without_pay', 'pending_termination'
           ), false) AS activo,
           COALESCE(latest_status.payroll_status IN ('liquidated', 'preliquidated'), false) AS liquidable,
           latest_assignment.snapshot_date AS "assignmentSnapshotDate",
           latest_assignment.agreement_source_id AS "assignmentAgreementCode",
           latest_assignment.agreement_name AS "assignmentAgreementName",
           latest_assignment.category_name AS "assignmentCategoryName",
           latest_assignment.role_name AS "assignmentRoleName",
           latest_assignment.department_source_id AS "departmentSourceId",
           latest_assignment.department_name AS "departmentName",
           latest_assignment.area_name AS "areaName",
           latest_assignment.budget_structure AS "budgetStructure",
           latest_assignment.budget_detail AS "budgetDetail",
           crosswalk.match_status AS "crosswalkStatus",
           crosswalk.match_method AS "crosswalkMethod",
           crosswalk.confidence AS "crosswalkConfidence",
           crosswalk.evidence AS "crosswalkEvidence",
           crosswalk.grh_source_id AS "crosswalkGrhSourceId",
           crosswalk.personas_source_id AS "personasSourceId",
           crosswalk.valid_from AS "crosswalkValidFrom",
           crosswalk.reviewed_by AS "crosswalkReviewedBy",
           crosswalk.reviewed_at AS "crosswalkReviewedAt"
    FROM employment_contract contract
    JOIN person_identity identity ON identity.id = contract.person_id
    LEFT JOIN grh_effective_employees_v1 employee
      ON employee.company_id = contract.legacy_company_id
     AND employee.legajo = contract.legacy_legajo
     AND contract.source_system = 'GRH'
    LEFT JOIN crosswalk_persona crosswalk
      ON crosswalk.person_id = identity.id
     AND crosswalk.valid_to IS NULL
    LEFT JOIN vw_empleado_actual control ON control.employment_contract_id = contract.id
    LEFT JOIN LATERAL (
      SELECT snapshot.*
      FROM employment_status_snapshot snapshot
      WHERE snapshot.employment_contract_id = contract.id
        AND snapshot.source_batch_id = contract.source_batch_id
        AND snapshot.source_system = contract.source_system
      ORDER BY snapshot.snapshot_date DESC
      LIMIT 1
    ) latest_status ON true
    LEFT JOIN grh_effective_payroll_run_v1 payroll_run ON payroll_run.id = latest_status.payroll_run_id
    LEFT JOIN LATERAL (
      SELECT assignment.*
      FROM payroll_snapshot_assignment assignment
      WHERE assignment.employment_contract_id = contract.id
        AND assignment.source_batch_id = contract.source_batch_id
        AND assignment.source_system = contract.source_system
      ORDER BY assignment.snapshot_date DESC
      LIMIT 1
    ) latest_assignment ON true
    WHERE (${identifierSql.clause}) AND (contract.source_system='GRH' ${nativeScope})
    ORDER BY contract.legacy_company_id, contract.legacy_legajo
    LIMIT 2
  `, detailValues);
  if (!rows.length) return { status: 404, payload: { ok: false, code: 'EMPLOYEE_NOT_FOUND', error: 'Legajo no encontrado' } };
  if (rows.length > 1) {
    return {
      status: 409,
      payload: {
        ok: false,
        code: 'EMPLOYEE_IDENTIFIER_AMBIGUOUS',
        error: 'El legajo existe en más de una compañía; seleccioná la ficha desde el directorio.'
      }
    };
  }
  const {__contractReadVersion: contractReadVersion,__identityReadVersion: identityReadVersion,...row}=rows[0];
  let adoption=null,currentAdopted=null;
  if (row.recordOrigin === 'MUNICONTROL') {
    const marker=safeJsonObject(safeJsonObject(row.rawFields).native);
    const adopted=Object.hasOwn(marker,'adoptionProposalId')||Object.hasOwn(marker,'adoptionReviewId');
    if(!adopted){
      if(typeof options.resolveCurrentEmployee!=='function')return nativeEmployeeDetail(row,recordYear);
      const first=await options.resolveCurrentEmployee(row.contractId),c=first.contract;
      if(c.recordKind!=='hire'||c.readVersion!==contractReadVersion||c.identityReadVersion!==identityReadVersion||first.scope.tenantId!==tenantId||first.scope.companyId!==Number(row.companyId)||c.id!==row.contractId||c.personId!==row.canonicalPersonId||c.legajo!==row.legajo||c.registrationId!==marker.registrationId)throw new NativeEmployeeReadError('CHANGED',409,'Cambió el legajo durante la consulta. Volvé a abrir su ficha.');
      const fresh=await options.resolveCurrentEmployee(row.contractId);
      if(JSON.stringify(first)!==JSON.stringify(fresh))throw new NativeEmployeeReadError('CHANGED',409,'Cambió el legajo durante la consulta. Volvé a abrir su ficha.');
      const result=nativeEmployeeDetail({...row,fechaIngreso:c.startDate,fechaEgreso:c.endDate,administrativeStatus:c.status,activo:c.status==='active'},recordYear);
      result.payload.data.legalReference=c.legalReference;result.payload.data.createdAt=c.registeredAt;
      result.payload.meta.currentEmploymentVerified=true;
      return result;
    }
    if(typeof options.resolveAdoptionHistory!=='function')throw new AdoptionHistoryError('UNAVAILABLE',503,'No se pudieron verificar los antecedentes del legajo. Volvé a consultar.');
    adoption=await options.resolveAdoptionHistory(row.contractId);
    if(adoption.contract.readVersion!==contractReadVersion||adoption.contract.identityReadVersion!==identityReadVersion||adoption.scope.tenantId!==tenantId||adoption.scope.companyId!==Number(row.companyId)
      ||adoption.contract.id!==row.contractId||adoption.contract.personId!==row.canonicalPersonId||adoption.contract.legajo!==row.legajo||adoption.contract.registrationId!==marker.registrationId)
      throw new AdoptionHistoryError('CHANGED',409,'Cambió el legajo durante la consulta. Volvé a abrir su ficha.');
    if(typeof options.resolveCurrentEmployee==='function'){
      currentAdopted=await options.resolveCurrentEmployee(row.contractId);const c=currentAdopted.contract;
      if(c.recordKind!=='adopted'||c.readVersion!==contractReadVersion||c.identityReadVersion!==identityReadVersion||c.id!==row.contractId||c.personId!==row.canonicalPersonId||c.legajo!==row.legajo||c.registrationId!==marker.registrationId||currentAdopted.scope.tenantId!==tenantId||currentAdopted.scope.companyId!==Number(row.companyId))throw new NativeEmployeeReadError('CHANGED',409,'Cambió el legajo durante la consulta. Volvé a abrir su ficha.');
    }
    const archived=await sql.query(`SELECT e.telefono,e.email,e.domicilio,e.localidad,e.gremio,e.lugar_trabajo AS "lugarTrabajo",e.profesion,
      (SELECT to_jsonb(s) FROM employment_status_snapshot s WHERE s.employment_contract_id=$3::uuid AND s.source_batch_id=$4::uuid AND s.source_system='GRH' ORDER BY s.snapshot_date DESC LIMIT 1) AS "statusSnapshot",
      (SELECT to_jsonb(a) FROM payroll_snapshot_assignment a WHERE a.employment_contract_id=$3::uuid AND a.source_batch_id=$4::uuid AND a.source_system='GRH' ORDER BY a.snapshot_date DESC LIMIT 1) AS "assignmentSnapshot"
      FROM grh_effective_employees_v1 e WHERE e.company_id=$1 AND e.legajo=$2 LIMIT 2`,[row.companyId,row.legajo,row.contractId,adoption.history.contractSourceBatchId]);
    if(!Array.isArray(archived)||archived.length>1)throw new AdoptionHistoryError('INVALID',503,'Los antecedentes no tienen una correspondencia única. Revisá su procedencia.');
    row.history={...adoption.history,readOnly:true,employee:archived[0]??null};
    row.legalReference=adoption.contract.legalReference;row.createdAt=adoption.contract.registeredAt;
    row.administrativeStatus=adoption.contract.status;row.activo=adoption.contract.status==='active';
    if(currentAdopted){const c=currentAdopted.contract;row.fechaIngreso=c.startDate;row.fechaEgreso=c.endDate;row.administrativeStatus=c.status;row.activo=c.status==='active';}
    row.liquidable=false;row.payrollStatus='not_liquidated';
    row.controlState='registro_municipal_sin_liquidacion_propia';
  }
  const relationParams = [row.companyId, row.legajo];
  const recordFrom = recordYear ? `${recordYear}-01-01` : null;
  const recordTo = recordYear ? `${recordYear + 1}-01-01` : null;
  const relationFilterParams = recordYear ? [...relationParams, recordFrom, recordTo] : relationParams;
  const countParams = recordYear
    ? [...relationParams, row.contractId, recordFrom, recordTo]
    : [...relationParams, row.contractId];
  const countYearClause = recordYear ? 'AND fecha >= $4::date AND fecha < $5::date' : '';
  const countLeaveYearClause = recordYear ? 'AND fecha_inicio >= $4::date AND fecha_inicio < $5::date' : '';
  const relationYearClause = recordYear ? 'AND absence.fecha >= $3::date AND absence.fecha < $4::date' : '';
  const relationLeaveYearClause = recordYear ? 'AND fecha_inicio >= $3::date AND fecha_inicio < $4::date' : '';
  const [
    [counts],
    absences,
    leaves,
    family,
    movements,
    assertions,
    sourceReferences,
    employmentHistory
  ] = await Promise.all([
    sql.query(`
      SELECT
        (SELECT count(*)::int FROM grh_effective_absences_v1 WHERE company_id = $1 AND legajo = $2 ${countYearClause}) AS "absenceTotal",
        (SELECT count(*)::int FROM grh_effective_leaves_v1 WHERE company_id = $1 AND legajo = $2 ${countLeaveYearClause}) AS "leaveTotal",
        (SELECT max(fecha_inicio) FROM grh_effective_leaves_v1
          WHERE fecha_inicio BETWEEN DATE '1900-01-01' AND DATE '2100-12-31') AS "leaveSourceMaxDate",
        (SELECT count(*)::int FROM grh_effective_family_v1 WHERE company_id = $1 AND legajo = $2) AS "familyTotal",
        (SELECT count(*)::int FROM grh_effective_employment_movement_v1 WHERE employment_contract_id = $3::uuid) AS "movementTotal"
    `, countParams),
    sql.query(`
      SELECT absence.fecha, absence.motivo_code AS "motivoCode", catalog.label AS motivo,
             absence.cantidad, absence.dias, absence.fecha_hasta AS "fechaHasta",
             absence.comentario, absence.source_payload AS "rawFields"
      FROM grh_effective_absences_v1 absence
      LEFT JOIN grh_effective_catalog_rows_v1 catalog
        ON catalog.catalog = 'absence_reasons'
       AND catalog.source_payload #>> '{sourceKey,reasonCode}' = absence.motivo_code
      WHERE absence.company_id = $1 AND absence.legajo = $2
      ${relationYearClause}
      ORDER BY absence.fecha DESC
      LIMIT ${DETAIL_EVENT_LIMIT}
    `, relationFilterParams),
    sql.query(`
      SELECT periodo, tipo, fecha_inicio AS "fechaInicio", fecha_fin AS "fechaFin",
             dias, observaciones, source_payload AS "rawFields"
      FROM grh_effective_leaves_v1
      WHERE company_id = $1 AND legajo = $2
      ${relationLeaveYearClause}
      ORDER BY fecha_inicio DESC
      LIMIT ${DETAIL_EVENT_LIMIT}
    `, relationFilterParams),
    sql.query(`
      SELECT family.family_id AS "familyId", family.nombre, family.sexo,
             family.fecha_nacimiento AS "fechaNacimiento", family.dni, family.cuil,
             family.vinculo_code AS "vinculoCode", catalog.label AS vinculo,
             family.fecha_baja AS "fechaBaja", family.source_payload AS "rawFields"
      FROM grh_effective_family_v1 family
      LEFT JOIN grh_effective_catalog_rows_v1 catalog
        ON catalog.catalog = 'family_relationships'
       AND catalog.source_payload #>> '{sourceKey,relationshipId}' = family.vinculo_code
      WHERE family.company_id = $1 AND family.legajo = $2
      ORDER BY family.fecha_baja NULLS FIRST, family.nombre
      LIMIT ${DETAIL_EVENT_LIMIT}
    `, relationParams),
    sql.query(`
      SELECT movement_period AS "movementPeriod", payroll_type AS "payrollType",
             movement_type AS "movementType", concept_source_id AS "conceptSourceId",
             cost_center_source_id AS "costCenterSourceId", quantity,
             installment, legal_instrument AS "legalInstrument",
             movement_status AS "movementStatus", source_id AS "sourceId",
             source_payload AS "rawFields"
      FROM grh_effective_employment_movement_v1
      WHERE employment_contract_id = $1::uuid
      ORDER BY movement_period DESC, source_id DESC
      LIMIT ${DETAIL_MOVEMENT_LIMIT}
    `, [row.contractId]),
    sql.query(`
      SELECT attribute_name AS "attributeName", raw_value AS "rawValue",
             normalized_value AS "normalizedValue", source_system AS "sourceSystem",
             source_entity AS "sourceEntity", source_id AS "sourceId",
             confidence, evidence, eligible_for_promotion AS "eligibleForPromotion",
             preferred, valid_from AS "validFrom"
      FROM person_identity_assertion
      WHERE person_id = $1::uuid AND valid_to IS NULL
      ORDER BY source_system, attribute_name, valid_from DESC
    `, [row.canonicalPersonId]),
    sql.query(`
      SELECT source_system AS "sourceSystem", source_entity AS "sourceEntity",
             source_id AS "sourceId", source_batch_id AS "sourceBatchId",
             canonical_entity AS "canonicalEntity", canonical_id AS "canonicalId",
             match_method AS "matchMethod", confidence, evidence,
             valid_from AS "validFrom"
      FROM source_xref
      WHERE canonical_id = ANY($1::uuid[]) AND valid_to IS NULL
      ORDER BY source_system, canonical_entity, source_entity, source_id
    `, [[row.canonicalPersonId, row.contractId]]),
    sql.query(`
      SELECT contract.id AS "contractId", contract.legacy_company_id AS "companyId",
             contract.legacy_legajo AS legajo,
             contract.source_system AS "recordOrigin", contract.start_date AS "startDate",
             contract.end_date AS "endDate", contract.status,
             contract.source_payload #>> '{employment,organizationName}' AS organization,
             contract.source_payload #>> '{employment,sectorName}' AS sector,
             contract.source_payload #>> '{employment,cargoName}' AS role
      FROM employment_contract contract
      WHERE contract.person_id = $1::uuid
      ${adoption ? "AND contract.legacy_company_id=$2 AND (contract.source_system='GRH' OR (contract.source_system='MUNICONTROL' AND contract.tenant_id=$3::uuid))" : ''}
      ORDER BY contract.start_date DESC NULLS LAST, contract.legacy_company_id, contract.legacy_legajo
    `, adoption ? [row.canonicalPersonId,row.companyId,tenantId] : [row.canonicalPersonId])
  ]);

  const rawFields = safeJsonObject(row.rawFields);
  const memberships = Array.isArray(rawFields.unionMemberships) ? rawFields.unionMemberships : [];
  const matched = row.crosswalkStatus === 'matched';
  const personasAssertions = matched
    ? assertions.filter((assertion) => assertion.sourceSystem === 'PERSONAS')
    : [];
  const visibleAssertions = matched
    ? assertions
    : assertions.filter((assertion) => assertion.sourceSystem !== 'PERSONAS');
  const visibleSourceReferences = matched
    ? sourceReferences
    : sourceReferences.filter((reference) => reference.sourceSystem !== 'PERSONAS');
  const personasAddresses = assertionValue(personasAssertions, 'PERSONAS', 'address');
  const personasTerritory = assertionValue(personasAssertions, 'PERSONAS', 'territory');
  const personasPhone = assertionValue(personasAssertions, 'PERSONAS', 'phone');
  const personasEmail = assertionValue(personasAssertions, 'PERSONAS', 'email');
  const controlState = row.controlState
    || (row.administrativeStatus === 'inactive' ? 'inactivo_administrativo' : 'sin_clasificar');
  const contactAvailable = personasPhone !== null || personasEmail !== null;
  const personasReason = matched
    ? null
    : row.crosswalkStatus === 'ambiguous'
      ? 'Existen candidatos, pero la identidad no fue vinculada automáticamente.'
      : row.crosswalkStatus === 'unmatched'
        ? 'No se encontró una identidad PERSONAS con evidencia suficiente.'
        : 'El crosswalk PERSONAS todavía no está disponible para esta identidad.';

  if(adoption){
    for(const [key,received,maximum] of [['absenceTotal',absences,DETAIL_EVENT_LIMIT],['leaveTotal',leaves,DETAIL_EVENT_LIMIT],['familyTotal',family,DETAIL_EVENT_LIMIT],['movementTotal',movements,DETAIL_MOVEMENT_LIMIT]]){
      const total=counts?.[key];
      if(!Number.isSafeInteger(total)||total<0||!Array.isArray(received)||received.length!==Math.min(total,maximum))throw new AdoptionHistoryError('INCOMPLETE',503,'No se pudo comprobar la cantidad de antecedentes. Volvé a consultar.');
    }
    const fresh=await options.resolveAdoptionHistory(row.contractId);
    if(JSON.stringify(fresh)!==JSON.stringify(adoption))throw new AdoptionHistoryError('CHANGED',409,'Cambió el legajo o la procedencia durante la consulta. Volvé a abrir su ficha.');
    if(currentAdopted&&JSON.stringify(await options.resolveCurrentEmployee(row.contractId))!==JSON.stringify(currentAdopted))throw new NativeEmployeeReadError('CHANGED',409,'Cambió el historial laboral durante la consulta. Volvé a abrir su ficha.');
  }

  return {
    status: 200,
    payload: {
      ok: true,
      data: {
        ...row,
        controlState,
        organizacion: rawFields.employment?.organizationName ?? row.departmentName ?? null,
        sector: rawFields.employment?.sectorName ?? row.sector ?? row.areaName ?? null,
        categoria: rawFields.employment?.categoryName ?? row.categoria ?? row.assignmentCategoryName ?? null,
        convenio: rawFields.employment?.agreementName ?? row.convenio ?? row.assignmentAgreementName ?? null,
        cargo: rawFields.employment?.cargoName ?? row.cargo ?? row.assignmentRoleName ?? null,
        unionMemberships: memberships,
        identityAssertions: visibleAssertions,
        sourceReferences: visibleSourceReferences,
        employmentHistory,
        movements,
        ausencias: absences,
        licencias: leaves,
        familiares: family,
        personas: {
          available: matched,
          status: row.crosswalkStatus || 'not_loaded',
          sourceId: matched ? row.personasSourceId : null,
          matchMethod: row.crosswalkMethod,
          confidence: row.crosswalkConfidence === null ? null : Number(row.crosswalkConfidence),
          evidence: safeJsonObject(row.crosswalkEvidence),
          validFrom: row.crosswalkValidFrom,
          reason: personasReason,
          contact: {
            available: contactAvailable,
            phone: personasPhone,
            email: personasEmail,
            reason: contactAvailable ? null : 'PERSONAS no aportó teléfono ni email para esta identidad vinculada.'
          },
          domiciles: matched && Array.isArray(personasAddresses) ? personasAddresses : [],
          territory: matched ? safeJsonObject(personasTerritory) : {},
          assertions: personasAssertions
        }
      },
      meta: {
        ...(adoption?{source:'MUNICONTROL',history:{...adoption.history,readOnly:true},currentEmploymentVerified:true}:{}),
        absenceTotal: Number(counts?.absenceTotal || 0),
        leaveTotal: Number(counts?.leaveTotal || 0),
        familyTotal: Number(counts?.familyTotal || 0),
        movementTotal: Number(counts?.movementTotal || 0),
        leaveSourceMaxDate: counts?.leaveSourceMaxDate || null,
        relationRowsCappedAt: DETAIL_EVENT_LIMIT,
        movementRowsCappedAt: DETAIL_MOVEMENT_LIMIT,
        recordYear,
        relationRowsComplete:
          Number(counts?.absenceTotal || 0) <= DETAIL_EVENT_LIMIT
          && Number(counts?.leaveTotal || 0) <= DETAIL_EVENT_LIMIT
          && Number(counts?.familyTotal || 0) <= DETAIL_EVENT_LIMIT
          && (!adoption || Number(counts?.movementTotal || 0) <= DETAIL_MOVEMENT_LIMIT)
      }
    }
  };
}

function createEmployeesReadPhaseTrace(report, now) {
  const tick = () => {
    try { const value = now(); return typeof value === 'number' && Number.isFinite(value) ? value : null; }
    catch { return null; }
  };
  const elapsed = (from, to) => {
    if (from === null || to === null) return null;
    const value = to - from;
    return Number.isFinite(value) && value >= 0 ? Math.round(value) : null;
  };
  const origin = tick();
  let sequence = 0;
  const emit = (phase, event, step, from = null, outcome = null) => {
    const at = tick();
    const diagnostic = Object.freeze({
      version: 'employees-read-phase.v1', phase, event, step,
      elapsedMs: elapsed(origin, at), durationMs: from === null ? null : elapsed(from, at), outcome,
    });
    try {
      const pending = report(diagnostic);
      if (pending && typeof pending.then === 'function') void Promise.resolve(pending).catch(() => {});
    } catch {}
  };
  emit('request', 'start', 0);
  return Object.freeze({
    async read(phase, work) {
      const step = ++sequence, started = tick();
      emit(phase, 'start', step);
      try {
        const value = await work();
        emit(phase, 'end', step, started, 'fulfilled');
        return value;
      } catch (error) {
        emit(phase, 'end', step, started, 'rejected');
        throw error;
      }
    },
    sync(phase, work) {
      const step = ++sequence, started = tick();
      emit(phase, 'start', step);
      try {
        const value = work();
        emit(phase, 'end', step, started, 'fulfilled');
        return value;
      } catch (error) {
        emit(phase, 'end', step, started, 'rejected');
        throw error;
      }
    },
    finish() { emit('request', 'finish', 0, origin); },
  });
}

export function createInternalDataHandler(dependencies = {}) {
  const requireAccess = dependencies.requireCompatibleInternalAccess ?? requireCompatibleInternalAccess;
  const getSql = dependencies.getInternalSql ?? getInternalSql;
  const getPayrollSql = dependencies.getActionCenterSql ?? getActionCenterSql;
  const getTenantSession = dependencies.actionMutationSession ?? actionMutationSession;
  const env = dependencies.env ?? process.env;
  const reportReadFailure = dependencies.reportReadFailure ?? ((diagnostic) => console.error('[internal-data]', diagnostic));
  const reportEmployeesPhase = dependencies.reportEmployeesPhase ?? ((diagnostic) => console.info('[internal-data:employees-phase]', diagnostic));
  const reportManagementPhase = dependencies.reportManagementPhase ?? ((diagnostic) => console.info('[internal-data:management-phase]', diagnostic));
  const employeesPhaseNow = dependencies.employeesPhaseNow ?? (() => performance.now());

  return async function handler(req, res) {
    if (String(req.method || 'GET').toUpperCase() !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Método no permitido' });
    }
    let resource = 'unknown';
    let employeePhases = null;
    const readPhase = (phase, work) => employeePhases ? employeePhases.read(phase, work) : work();
    const syncPhase = (phase, work) => employeePhases ? employeePhases.sync(phase, work) : work();
    try {
      resource = queryValue(req, 'resource', 'summary').toLowerCase();
      if (resource === 'employees') employeePhases = createEmployeesReadPhaseTrace(reportEmployeesPhase, employeesPhaseNow);
      const requiredCapabilities = capabilitiesForInternalDataResource(resource);
      const access = await readPhase('access', () => requireAccess(req, res, {
        env,
        requiredCapabilities: requiredCapabilities ?? [],
        requireDataPlaneReady: true,
        requireCertifiedDataBinding: true,
        allowLegacy: false,
      }));
      if (!access) return undefined;
      if (!requiredCapabilities) {
        return send(res, 400, { ok: false, code: 'UNKNOWN_RESOURCE', error: 'Recurso desconocido' });
      }
      if(resource==='nativeroster'){
        const result=await internalNativeRoster(busyRetrySql(await getSql()),req,access.principal,getTenantSession(access,env));
        return send(res,result.status,result.payload);
      }
      if(resource==='employmentadoptionreview'){
        const result=await internalAdoptionReview(await getSql(),req,access.principal,getTenantSession(access,env));
        return send(res,result.status,result.payload);
      }
      if (resource === 'budgetapproved') {
        const result = budgetApproved();
        return send(res, result.status, result.payload);
      }
      if (resource === 'budgetpayrollcatalog' || resource === 'budgetpayrollroster') {
        const result = await internalBudgetPayroll(await getPayrollSql(env), req, access.principal, getTenantSession(access, env));
        return send(res, result.status, result.payload);
      }
      if (resource === 'payrollexportroster') {
        const result = await internalPayrollRoster(await getPayrollSql(env), req, access.principal, getTenantSession(access, env));
        return send(res,result.status,result.payload);
      }
      if (resource === 'payrollentityexport') {
        const result = await internalPayrollEntityExport(await getPayrollSql(env), req, access.principal, getTenantSession(access, env));
        return send(res, result.status, result.payload);
      }
      if (resource === 'payrollsourcereport') {
        const result = await internalPayrollSourceReport(await getPayrollSql(env), req, access.principal, getTenantSession(access, env));
        return send(res,result.status,result.payload);
      }
      if (resource === 'owngrhstatementlines') {
        const result = await internalOwnGrhStatementLines(await getPayrollSql(env), req, access.principal, getTenantSession(access, env));
        return send(res, result.status, result.payload);
      }
      if (resource === 'employeepayrolldocuments') {
        const result = await employeePayrollDocuments(await getPayrollSql(env), req, access.principal, getTenantSession(access, env));
        return send(res, result.status, result.payload);
      }
      if (resource === 'employeepayrolldetail') {
        const result = await employeePayrollDetail(await getPayrollSql(env), req, access.principal, getTenantSession(access, env));
        return send(res, result.status, result.payload);
      }
      if (resource === 'employeepayroll') {
        const tenantSession = getTenantSession(access, env);
        const sql = await getPayrollSql(env);
        const result = await employeePayroll(sql, req, access.principal, tenantSession);
        return send(res, result.status, result.payload);
      }
      const sql = await readPhase('source_client', () => getSql());
      const sourceBinding = { ...directorySourceBinding(env), tenantId: access.principal?.tenant?.id };
      let sourceSnapshot;
      try{sourceSnapshot=await readPhase('source_identity', () => effectiveSourceSnapshot(sql,sourceBinding));}
      catch(error){
        // Empty imported cohorts use current authenticated municipal proofs.
        // A partial imported cohort never becomes a silently truncated census.
        const target=queryValue(req,'contractId').toLowerCase();
        if(!['employees','employee'].includes(resource)||access.mode!=='managed'||error?.code!=='GRH_SOURCE_SCOPE_INVALID'||!sourceBinding.database||!sourceBinding.companyId)throw error;
        const currentSql=await readPhase('native_client', () => getPayrollSql(env)),currentSession=getTenantSession(access,env);
        if(resource==='employees'){
          const first=await readPhase('native_before', () => readNativeDirectorySnapshot(currentSql,access.principal,currentSession,sourceBinding));
          if(first.imported!==0)throw error;
          const result=await readPhase('directory', () => employees(sql,req,{...sourceBinding,lifecycleContext:employeeContext(access.principal,currentSession)},{nativeOnly:true}));
          const fresh=await readPhase('native_after', () => readNativeDirectorySnapshot(currentSql,access.principal,currentSession,sourceBinding));
          if(first.token!==fresh.token||JSON.stringify(first.scope)!==JSON.stringify(fresh.scope)||fresh.imported!==0||result.status===200&&(result.currentCensusTotal??result.payload.scope?.totalContracts)!==first.total)throw new NativeEmployeeReadError('CHANGED',409,'El padrón o su ámbito cambiaron durante la consulta. Volvé a consultar.');
          return syncPhase('response', () => send(res,result.status,result.payload));
        }
        if(!adoptionUuid(target))throw error;
        let first;
        try{first=await readAdoptionHistory(currentSql,access.principal,currentSession,target,sourceBinding);}
        catch(historyError){
          if(historyError?.code!=='EMPLOYMENT_ADOPTION_HISTORY_NOT_FOUND')throw historyError;
          const initial=await readNativeEmployee(currentSql,access.principal,currentSession,target,sourceBinding);let consumed=false;
          const result=await employee(sql,req,access.principal.tenant.id,{resolveCurrentEmployee:async id=>{if(!consumed&&id.toLowerCase()===target){consumed=true;return initial;}return readNativeEmployee(currentSql,access.principal,currentSession,id,sourceBinding);}});
          if(!result.payload.meta?.currentEmploymentVerified)throw error;
          return send(res,result.status,result.payload);
        }
        let used=false;
        const result=await employee(sql,req,access.principal.tenant.id,{resolveAdoptionHistory:async id=>{if(!used&&id===target){used=true;return first;}return readAdoptionHistory(await getPayrollSql(env),access.principal,getTenantSession(access,env),id,sourceBinding);},resolveCurrentEmployee:async id=>readNativeEmployee(currentSql,access.principal,currentSession,id,sourceBinding)});
        if(!result.payload.meta?.currentEmploymentVerified)throw error;
        return send(res,result.status,result.payload);
      }
      const respond = async (status, payload) => {
        await readPhase('source_bookend', () => assertEffectiveSourceSnapshot(sql, sourceBinding, sourceSnapshot));
        return syncPhase('response', () => send(res, status, payload));
      };
      if(resource==='payrolldocumentbatch'){
        const result=await internalPayrollDocumentBatch(sql,req,sourceBinding,sourceSnapshot,{readRoster:async datasetId=>internalPayrollRoster(await getPayrollSql(env),{query:{resource:'payrollexportroster',datasetId}},access.principal,getTenantSession(access,env))});
        return await respond(result.status,result.payload);
      }
      if (resource === 'summary') return await respond( 200, await summary(sql));
      if (resource === 'structure') return await respond( 200, await structure(sql));
      if (resource === 'integrationquality') return await respond( 200, await integrationQuality(sql));
      if (resource === 'payrollcontrol') return await respond( 200, await payrollControl(sql));
      if (resource === 'absenceanalytics') {
        const result = await absenceAnalytics(sql, req);
        return await respond( result.status, result.payload);
      }
      if (resource === 'absenceperson') {
        const result = await internalAbsencePerson(sql,req,sourceBinding,sourceSnapshot,{readEvents:absenceEvents});
        return await respond(result.status,result.payload);
      }
      if (resource === 'absencepeople') {
        const result = await absencePeople(sql, req);
        if(result.status===200)result.payload.meta={...result.payload.meta,snapshot:sourceSnapshot,tenantId:sourceBinding.tenantId};
        return await respond(result.status,result.payload);
      }
      if (resource === 'absenceevents') {
        const result = await absenceEvents(sql, req, { sourceBinding });
        if(result.status===200)result.payload.meta={...result.payload.meta,snapshot:sourceSnapshot,tenantId:sourceBinding.tenantId};
        return await respond( result.status, result.payload);
      }
      if (resource === 'leavenormative') {
        const result = await leaveNormative(sql);
        return await respond( result.status, result.payload);
      }
      if (resource === 'leavepreview') {
        const result = await leavePreview(sql, req);
        return await respond( result.status, result.payload);
      }
      if (resource === 'managementanalytics') {
        const probe = typeof req.query?.probe === 'string' ? req.query.probe : null;
        const result = await managementAnalytics(sql, {
          probe, sequential: env.MANAGEMENT_ANALYTICS_SEQUENTIAL === '1', report: reportManagementPhase,
        });
        return await respond( result.status, result.payload);
      }
      if (resource === 'qualityoverview') {
        const result = await qualityOverview(sql);
        return await respond( result.status, result.payload);
      }
      if (resource === 'qualityissues') {
        const result = await qualityIssues(sql, req);
        return await respond( result.status, result.payload);
      }
      if (resource === 'importlineage') {
        const result = await importLineage(sql);
        return await respond( result.status, result.payload);
      }
      if (resource === 'employees') {
        const nativeRead=access.mode==='managed';
        const probe=queryValue(req,'probe')||null;
        if(probe!==null){
          // Read-only diagnostic of the directory query cost (S3-7). Same access, filters and
          // parameters as the page; the response carries only timing and the total count.
          if(!nativeRead||!DIRECTORY_PROBES.includes(probe))return await respond(400,{ok:false,code:'DIRECTORY_PROBE_INVALID',error:'La consulta de diagnóstico no existe.'});
          const binding=directorySourceBinding(env);
          if(!binding||!access.principal?.tenant?.id)return await respond(400,{ok:false,code:'DIRECTORY_PROBE_INVALID',error:'La consulta de diagnóstico no existe.'});
          const variant=probe==='directory-source'?binding:{...binding,tenantId:access.principal.tenant.id,lifecycleContext:employeeContext(access.principal,getTenantSession(access,env))};
          const started=performance.now();
          const probed=await readPhase('directory', () => employees(sql, req, variant, {currentNativeRead:probe==='directory-current'}));
          const durationMs=Math.round(performance.now()-started);
          const total=Number.isSafeInteger(probed?.payload?.pagination?.total)?probed.payload.pagination.total:null;
          return await respond(probed.status===200?200:probed.status,probed.status===200?{ok:true,probe:{query:probe,durationMs,total}}:probed.payload);
        }
        const before=nativeRead?await readPhase('native_before', async () => readNativeDirectorySnapshot(await getPayrollSql(env),access.principal,getTenantSession(access,env),sourceBinding)):null;
        const result = await readPhase('directory', () => employees(sql, req, (() => { const binding=directorySourceBinding(env); return binding && access.mode==='managed' && access.principal?.tenant?.id ? {...binding,tenantId:access.principal.tenant.id,lifecycleContext:employeeContext(access.principal,getTenantSession(access,env))} : binding; })(),{currentNativeRead:access.mode==='managed',mixedStatusBatch:mixedStatusCanaryEnabled(env,before,access.principal)}));
        if(nativeRead){const after=await readPhase('native_after', async () => readNativeDirectorySnapshot(await getPayrollSql(env),access.principal,getTenantSession(access,env),sourceBinding));if(before.token!==after.token||JSON.stringify(before.scope)!==JSON.stringify(after.scope))throw new NativeEmployeeReadError('CHANGED',409,'El padrón o su ámbito cambiaron durante la consulta. Volvé a consultar.');}
        return await respond( result.status, result.payload);
      }
      if (resource === 'employee') {
        const result = await employee(sql, req, access.mode==='managed' ? access.principal?.tenant?.id : null,{
          resolveAdoptionHistory:async contractId=>readAdoptionHistory(await getPayrollSql(env),access.principal,getTenantSession(access,env),contractId,sourceBinding),
          ...(access.mode==='managed'?{resolveCurrentEmployee:async id=>readNativeEmployee(await getPayrollSql(env),access.principal,getTenantSession(access,env),id,sourceBinding)}:{})
        });
        if(result.status===200&&result.payload.data?.recordOrigin==='MUNICONTROL'&&!result.payload.meta?.currentEmploymentVerified){
          const lifecycle=await employmentLifecycleOperation(sql,access.principal,getTenantSession(access,env),'bootstrap',{contractId:result.payload.data.contractId});
          result.payload.data.administrativeStatus=lifecycle.employment.status;
          result.payload.data.activo=lifecycle.employment.status==='active';
        }
        return await respond( result.status, result.payload);
      }
      return await respond( 400, { ok: false, code: 'UNKNOWN_RESOURCE', error: 'Recurso desconocido' });
    } catch (error) {
      if(error instanceof NativeRosterError||error instanceof AdoptionReviewError||error instanceof AdoptionHistoryError||error instanceof NativeEmployeeReadError)return send(res,error.status,{ok:false,code:error.code,error:error.message});
      const failure = payrollReadFailure(error);
      const requestId = randomUUID();
      const safeResource = capabilitiesForInternalDataResource(resource) ? resource : 'unknown';
      reportReadFailure(payrollReadDiagnostic(error, safeResource, requestId));
      return send(res, failure.status, { ok: false, code: failure.code, error: failure.error, retryable: failure.retryable, requestId });
    } finally {
      employeePhases?.finish();
    }
  };
}

export default createInternalDataHandler();
