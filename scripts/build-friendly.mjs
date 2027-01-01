import crypto from 'node:crypto';
import { buildReleaseIdentity } from './build-release-identity.mjs';
import '../assets/app-routes.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyFriendlyPwaIdentity, applyFriendlySocialMetadata } from './apply-friendly-social-metadata.mjs';
import { buildLegalRegistry } from './build-legal-registry.mjs';
import { buildClockFleet } from './build-clock-fleet.mjs';
import { buildDocumentReader } from './build-document-reader.mjs';
import { buildReactIslands, buildLeaveRulesIsland } from './build-react-islands.mjs';
import { buildCharts } from './build-charts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// El sitio se arma en una carpeta aparte y recién al final se pasa a public/ archivo por archivo (cada uno con un
// reemplazo atómico). public/ nunca queda vacía ni a medio armar: si la plataforma de publicación está leyendo esa
// carpeta mientras corre la compilación (venía de la compilación anterior), ya no encuentra archivos borrados
// (ENOENT public/nomina-control.html, que cortaba una de cada dos publicaciones).
const publishedOutput = path.join(root, 'public');
const output = path.join(root, '.public-staging');
const shellFiles = [
  'assets/own-fiscal-facts-model.js',
  'assets/own-fiscal-correction-context.js',
  'assets/own-fiscal-facts-panel.js',
  'assets/own-fiscal-facts-panel.css',
  'assets/own-f931-contract.js',
  'assets/own-f931-history-admission.js',
  'assets/own-f931-preparation-model.js',
  'assets/own-f931-preparation-client.js',
  'assets/own-f931-export-layout.js',
  'assets/own-f931-export-model.js',
  'assets/own-f931-sipress.js',
  'assets/own-f931-contratos.js',
  'assets/own-f931-preparation-panel.js',
  'assets/own-f931-preparation-panel.css',
  'assets/own-period-participation-model.js',
  'assets/own-art-days-model.js',
  'assets/own-art-days-panel.js',
  'assets/own-art-days-panel.css',
  'assets/own-art-report-model.js',
  'assets/own-osep-report-model.js',
  'assets/payroll-osep-206-generator.js',
  'assets/own-art-report-panel.js',
  'assets/own-art-report-panel.css',
  'assets/own-art-report-export.js',
  'assets/art-extra-suss-template.js',
  'assets/own-program-coverage-model.js',
  'assets/own-program-coverage-panel.js',
  'assets/own-period-participation-program.js',
  'assets/own-period-participation-panel.js',
  'assets/own-period-participation-panel.css',
  'assets/own-salary-seniority-model.js',
  'assets/own-salary-seniority-panel.js',
  'assets/own-salary-seniority-panel.css',
  'assets/own-salary-seniority-collective.js',
  'assets/own-salary-seniority-collective-panel.js',
  'assets/own-collective-jobs-client.js',
  'assets/own-collective-jobs-panel.js',
  'assets/own-contract-working-time-model.js',
  'assets/own-contract-working-time-panel.js',
  'assets/own-contract-working-time-collective.js',
  'assets/own-contract-working-time-collective-panel.js',
  'assets/own-contract-working-time-panel.css',
  'assets/own-payroll-period-context.js',
  'assets/own-payroll-novelty-presence.js',
  'assets/own-agreement-working-time-model.js',
  'assets/own-agreement-working-time-program.js',
  'assets/own-agreement-working-time-workspace.js',
  'assets/own-agreement-working-time-panel.js',
  'assets/own-agreement-working-time-panel.css',
  'assets/period-carry-forward.js',
  'assets/own-contract-salary-conditions-model.js',
  'assets/own-contract-salary-conditions-native-model.js',
  'assets/own-contract-salary-conditions-native-panel.js',
  'assets/own-contract-salary-conditions-native-panel.css',
  'assets/own-payroll-conditions.js',
  'assets/own-payroll-response.js',
  'assets/own-payroll-liquidation-read.js',
  'assets/count-words.js',
  'assets/page-privacy.js',
  'assets/page-privacy-shim.js',
  'assets/own-payroll-close-read.js',
  'assets/own-payroll-read-pool.js',
  'assets/own-contract-salary-conditions-workspace.js',
  'assets/own-contract-salary-conditions-panel.js',
  'assets/own-contract-salary-conditions-pending.js',
  'assets/pending-bell-model.js',
  'assets/attendance-daily-notice.js',
  'assets/pending-bell.js',
  'assets/pending-bell.css',
  'assets/pending-bell-mount.js',
  'assets/approvals-pulse.js',
  'assets/own-contract-salary-conditions-panel.css',
  'assets/own-contract-family-payroll-facts-model.js',
  'assets/own-contract-family-payroll-facts-workspace.js',
  'assets/own-contract-family-payroll-facts-panel.js',
  'assets/own-contract-family-payroll-facts-selection.js',
  'assets/own-contract-family-payroll-facts-selection-panel.js',
  'assets/own-contract-family-payroll-facts-legajo-file.js',
  'assets/own-contract-family-payroll-facts-panel.css',
  'assets/own-period-classification-model.js',
  'assets/own-period-classification-panel.js',
  'assets/own-period-classification-panel.css',
  'assets/own-payroll-period-classification.js',
  'assets/own-payroll-employment-print-facts.js',
  'assets/employment-adoption-contract.js',
  'assets/employment-adoption-original-facts.js',
  'assets/employment-adoption-operational-cohort.js',
  'assets/employment-adoption-mixed-cohort.js',
  'assets/employment-source-declarations.js',
  'assets/employment-adoption-changes-ui.js',
  'assets/employment-adoption-preparation-model.js',
  'assets/employment-adoption-preparation-ui.js',
  'assets/employment-adoption-review-model.js',
  'assets/employment-adoption-review-ui.js',
  'assets/employment-adoption-review.css',
  'assets/attendance-area-effectivity-model.js',
  'assets/attendance-area-effectivity-ui.js',
  'assets/attendance-area-effectivity.css',
  'assets/grh-roster-sync-model.js',
  'assets/grh-roster-sync-ui.js',
  'assets/grh-roster-sync.css',
  'assets/municipal-adoption-operator-model.js',
  'assets/municipal-adoption-navigation-model.js',
  'assets/municipal-adoption-operator-ui.js',
  'assets/municipal-adoption-owner-decision-model.js',
  'assets/municipal-owner-adoption-workspace-model.js',
  'assets/municipal-owner-adoption-workspace.js',
  'assets/municipal-owner-catalog-model.js',
  'assets/municipal-owner-catalog-workspace-model.js',
  'assets/municipal-owner-catalog-workspace.js',
  'assets/municipal-owner-salary-model.js',
  'assets/municipal-owner-salary-workspace-model.js',
  'assets/municipal-owner-salary-workspace.js',
  'assets/municipal-owner-program-model.js',
  'assets/municipal-owner-program-workspace-model.js',
  'assets/municipal-owner-program-workspace.js',
  'assets/position-assignment-model.js',
  'assets/position-assignment-client.js',
  'assets/position-assignment-panel.js',
  'assets/position-capture-panel.js',
  'assets/position-assignment.css',
  'assets/release-status-model.js',
  'assets/native-leave.js',
  'assets/native-leave-export.js',
  'assets/native-leave-model.js',
  'assets/native-leave-contract.js',
  'assets/native-leave.css',
  'assets/native-self.js',
  'assets/native-self-model.js',
  'assets/release-status-panel.js',
  'assets/release-status.css',
  'assets/app-routes.js',
  'login.html',
  'assets/access-portal.css',
  'activar-cuenta.html',
  'seguridad-cuenta.html',
  'friendly-dashboard.html',
  'modulos.html',
  'reportes-rrhh.html',
  'calidad-datos.html',
  'internal-dashboard.html',
  'centro-acciones.html',
  'control-horario-readiness.html',
  'attendance-readiness-evidence.v1.json',
  'control-horario-homologacion.html',
  'attendance-policy-candidates.v1.json',
  'fuentes-tiempo.html',
  'catalogo-tiempo.html',
  'assets/time-catalog-review.js',
  'assets/time-catalog-review-model.js',
  'assets/time-catalog-editor.js',
  'assets/time-catalog-bulk-assignment.js',
  'assets/time-catalog-bulk-decision.js',
  'assets/time-catalog-bulk-decision-ui.js',
  'assets/time-catalog-review.css',
  'assets/time-catalog-contract.js',
  'relojes-marcaciones.html',
  'asistencia-dispositivos.html',
  'assets/attendance-expected-devices-model.js',
  'assets/attendance-expected-devices-panel.js',
  'assets/attendance-expected-devices-panel.css',
  'assets/attendance-area-scopes-model.js',
  'assets/attendance-area-scopes-panel.js',
  'assets/attendance-area-scopes-panel.css',
  'homologacion-desarrollo.html',
  'assets/developer-homologation-panel.js',
  'assets/developer-homologation-manual.js',
  'assets/developer-homologation.css',
  'administracion-plataforma.html',
  'estructura.html',
  'integracion-datos.html',
  'nomina-control.html',
  'novedades-nomina.html',
  'importar-novedades-grh.html',
  'assets/payroll-grh-input.js',
  'assets/payroll-grh-import-model.js',
  'assets/payroll-record-identity.js',
  'assets/payroll-grh-import-panel.js',
  'assets/payroll-grh-import.css',
  'gestion-comparativa.html',
  'presupuesto-control.html',
  'ausentismo-control.html',
  'licencias-control.html',
  'calidad-operativa.html',
  'asistente.html',
  'centro-ayuda.html',
  'assets/internal-capability-gate.js',
  'assets/internal-shell-ux.js',
  'assets/mc-activity-bar.js',
  'assets/work-progress-bus.js',
  'assets/work-progress-model.js',
  'assets/work-progress.js',
  'assets/work-progress.css',
  'assets/novelty-approver-model.js',
  'assets/novelty-approver-banner.js',
  'assets/novelty-roles.css',
  'assets/batch-confirm-model.js',
  'assets/month-select.js',
  'assets/run-confirm-model.js',
  'assets/run-confirm-cards.js',
  'assets/run-confirm-home.js',
  'assets/date-es.js',
  'assets/date-field.js',
  'assets/date-field.css',
  'assets/approvals-drawer.js',
  'assets/approvals-drawer.css',
  'assets/workday-export.js',
  'assets/workday-panel.css',
  'assets/workday-panel.js',
  'assets/absence-person-model.js',
  'assets/absence-window-model.js',
  'assets/absence-person-reader.js',
  'assets/absence-person-panel.js',
  'assets/absence-person-report.js',
  'assets/absence-person-report-view.js',
  'assets/absence-person-report.css',
  'assets/absence-person-panel.css',
  'assets/workday-quick-analysis.js',
  'assets/workday-quick-panel.js',
  'assets/workday-panel-model.js',
  'assets/workday-review-causes.js',
  'assets/payroll-summary-pdf.js',
  'assets/employee-picker.js',
  'assets/employee-picker-model.js',
  'assets/employee-picker.css',
  'assets/payroll-summary-model.js',
  'assets/payroll-history-055.css',
  'assets/civil-date.js',
  'assets/employee-source-seniority-model.js',
  'assets/employee-elapsed-service.js',
  'assets/employee-elapsed-service.css',
  'assets/task-workspace.js',
  'assets/report-analysis.js',
  'assets/report-document.js',
  'assets/own-payroll-statement-evidence-model.js',
  'assets/report-centre.js',
  'assets/budget-structure-model.js',
  'assets/budget-payroll-model.js',
  'assets/budget-payroll-workbench.js',
  'assets/budget-structure-pdf.js',
  'assets/budget-structure-workbench.js',
  'assets/budget-structure-worker.js',
  'assets/budget-structure.css',
  'assets/structure-task-entry.css',
  'assets/structure-people.js',
  'assets/structure-people.css',
  'assets/payroll-bank-generator.js',
  'assets/mc-chart-loader.js',
  'assets/aggregate-chart-model.js',
  'assets/aggregate-chart-view.js',
  'assets/aggregate-charts.css',
  'assets/absence-charts.js',
  'assets/absence-report-pdf.js',
  'assets/absence-dashboard.css',
  'assets/quality-charts.js',
  'assets/structure-charts.js',
  'assets/own-run-charts.js',
  'assets/mc-charts.css',
  'assets/payroll-bank-generator-model.js',
  'assets/payroll-bank-generator-export.js',
  'assets/payroll-bank-reconciliation.js',
  'assets/payroll-bank-review-panel.js',
  'assets/payroll-bank-control-package.js',
  'assets/payroll-bank-generator.css',
  'assets/report-centre.css',
  'assets/payroll-comparison-model.js',
  'assets/payroll-comparison.js',
  'assets/payroll-comparison.css',
  'assets/own-payroll-comparison-model.js',
  'assets/own-payroll-comparison-panel.js',
  'assets/grh-single-precision.js',
  'assets/own-grh-comparison-model.js',
  'assets/own-grh-comparison-panel.js',
  'assets/own-payroll-comparison-panel.css',
  'assets/payroll-source-report-model.js',
  'assets/payroll-source-reports.js',
  'assets/export-sex-code.js',
  'assets/payroll-roster-model.js',
  'assets/payroll-roster-panel.js',
  'assets/payroll-entity-export-panel.js',
  'assets/entity-discount-export.js',
  'assets/payroll-entity-export-own.js',
  'assets/own-entity-export-model.js',
  'assets/own-entity-export-client.js',
  'assets/own-manual-xlsx.js',
  'assets/own-manual-docx.js',
  'assets/own-manual-source-model.js',
  'assets/own-manual-source-client.js',
  'assets/own-manual-embargos-model.js',
  'assets/own-manual-embargos-export.js',
  'assets/own-manual-tope45.js',
  'assets/own-manual-cajas.js',
  'assets/own-manual-art.js',
  'assets/own-manual-casa-gobierno.js',
  'assets/own-manual-agenda.js',
  'assets/own-manual-seos.js',
  'assets/own-manual-deliveries-panel.js',
  'assets/own-manual-deliveries-panel.css',
  'assets/fixed-width-1252.js',
  'assets/payroll-seguro-mutual-121.js',
  'assets/payroll-simple-fixed-files.js',
  'assets/own-agency-files-model.js',
  'assets/own-agency-files-export.js',
  'assets/own-agency-files-panel.js',
  'assets/own-agency-files-panel.css',
  'assets/own-office-docs-model.js',
  'assets/own-office-docs-source.js',
  'assets/own-office-docs-client.js',
  'assets/own-office-docs-pdf.js',
  'assets/own-office-docs-export.js',
  'assets/own-office-docs-panel.js',
  'assets/own-office-docs-panel.css',
  'assets/payroll-navigation.js',
  'assets/own-payroll-summary-model.js',
  'assets/own-payroll-summary-panel.js',
  'assets/own-payroll-summary.css',
  'assets/own-payroll-run-panel.js',
  'assets/own-run-departments.js',
  'assets/own-run-coverage.js',
  'assets/own-payroll-readiness-model.js',
  'assets/own-payroll-source-review.js',
  'assets/own-payroll-individual-panel.js',
  'assets/own-payroll-individual-panel.css',
  'assets/own-payroll-liquidation-model.js',
  'assets/own-payroll-recapture-model.js',
  'assets/own-payroll-annulment-model.js',
  'assets/own-payroll-annulment-panel.js',
  'assets/own-payroll-liquidation-panel.js',
  'assets/own-payroll-liquidation-panel.css',
  'assets/own-payroll-close-model.js',
  'assets/own-payroll-close-panel.js',
  'assets/own-payroll-close-panel.css',
  'assets/own-payroll-report-model.js',
  'assets/own-payroll-report-census-model.js',
  'assets/own-payroll-receipt-planilla-model.js',
  'assets/own-payroll-receipt-planilla-export.js',
  'assets/own-payroll-receipt-planilla-panel.js',
  'assets/own-payroll-receipt-planilla-panel.css',
  'assets/own-payroll-report-variables.js',
  'assets/own-payroll-report-legajo.js',
  'assets/own-payroll-report-statement.js',
  'assets/own-payroll-jurisdiction-model.js',
  'assets/own-payroll-report-panel.js',
  'assets/own-payroll-report-panel.css',
  'assets/own-payroll-receipt-model.js',
  'assets/own-payroll-official-receipt-model.js',
  'assets/own-payroll-receipt-print-facts.js',
  'assets/own-payroll-pdf-kit.js',
  'assets/own-payroll-receipt-pdf.js',
  'assets/own-payroll-receipt-panel.js',
  'assets/own-payroll-receipt-month.js',
  'assets/own-payroll-receipt-month-panel.js',
  'assets/own-payroll-receipt-panel.css',
  'assets/own-payroll-receipt-self.js',
  'assets/annual-position-budget-model.js',
  'assets/annual-position-budget-panel.js',
  'assets/annual-position-budget.css',
  'assets/position-comparison-model.js',
  'assets/position-comparison-panel.js',
  'assets/position-comparison.css',
  'assets/own-payroll-program-panel.js',
  'assets/own-program-formula-text.js', 'assets/own-program-steps.js',
  'assets/own-bank-accounts-panel.js',
  'assets/own-bank-accounts-panel.css',
  'assets/own-bank-accounts-model.js',
  'assets/grh-bank-accounts-import.js',
  'assets/office-acreditation-accounts.js',
  'assets/own-bank-accounts-workspace-model.js',
  'assets/own-bank-output-model.js',
  'assets/own-bank-output-export.js',
  'assets/own-bank-output-credicoop.js',
  'assets/own-bank-output-transfers-var.js',
  'assets/own-bank-output-layouts.js',
  'assets/own-bank-output-routing.js',
  'assets/own-bank-output-santander.js',
  'assets/own-bank-output-htc.js',
  'assets/own-bank-output-general.js',
  'assets/own-bank-output-office.js',
  'assets/own-bank-output-month-pack.js',
  'assets/own-bank-output-panel.js',
  'assets/own-bank-output-panel.css',
  'assets/own-payroll-accounting-panel.js',
  'assets/own-payroll-accounting-panel.css',
  'assets/own-payroll-accounting-model.js',
  'assets/own-payroll-accounting-workspace-model.js',
  'assets/own-payroll-imputation-model.js',
  'assets/own-payroll-imputation-workspace-model.js',
  'assets/own-payroll-imputation-panel.js',
  'assets/own-gaf-export-panel.js',
  'assets/own-gaf-export-model.js',
  'assets/own-gaf-export-layout.js',
  'assets/own-receipt-signature-model.js',
  'assets/own-receipt-signature-panel.js',
  'assets/own-receipt-signature-client.js',
  'assets/grh-archive-model.js',
  'assets/grh-archive-panel.js',
  'assets/grh-archive.css',
  'assets/own-sources-model.js',
  'assets/own-sources-panel.js',
  'assets/own-sources.css',
  'assets/own-payroll-imputation-panel.css',
  'assets/own-payroll-journal-model.js',
  'assets/own-payroll-journal-panel.js',
  'assets/own-payroll-journal-panel.css',
  'assets/own-payroll-reconciliation-model.js',
  'assets/own-payroll-reconciliation-panel.js',
  'assets/own-payroll-reconciliation-panel.css',
  'assets/own-payroll-program-panel.css',
  'assets/own-payroll-program-workspace-model.js',
  'assets/own-payroll-program-prepared-draft.js',
  'assets/native-salary-stream-model.js',
  'assets/own-payroll-program-precision.js',
  'assets/own-payroll-program-model.js',
  'assets/own-payroll-program-copy-model.js',
  'assets/own-payroll-program-scale-reference-model.js',
  'assets/own-payroll-program-scale-reference-panel.js',
  'assets/own-payroll-run-panel.css',
  'assets/own-payroll-run-workspace-model.js',
  'assets/own-payroll-run-reader.js',
  'assets/own-payroll-historical-result-model.js',
  'assets/own-payroll-official-snapshot-model.js',
  'assets/own-payroll-source-coverage.js',
  'assets/own-payroll-capped-deductions.js',
  'assets/own-payroll-capped-sources.js',
  'assets/own-payroll-quantity-only-inputs.js',
  'assets/own-payroll-quantity-only-capture.js',
  'assets/own-payroll-declared-adjustments.js',
  'assets/own-payroll-declared-adjustments-capture.js',
  'assets/own-payroll-monthly-forced-amounts.js',
  'assets/own-payroll-run-model.js',
  'assets/own-payroll-run-date.js',
  'assets/own-payroll-engine.js',
  'assets/own-payroll-expression.js',
  'assets/own-payroll-special-methods.js',
  'assets/own-payroll-quantity.js',
  'assets/own-payroll-quantity-program.js',
  'assets/own-payroll-family-facts.js',
  'assets/own-payroll-family-tariffs.js',
  'assets/own-payroll-policy-validity.js',
  'assets/own-payroll-catalogue-values.js',
  'assets/own-payroll-optional-scales.js',
  'assets/own-payroll-conditional-sources.js',
  'assets/own-payroll-official-program.js',
  'assets/own-payroll-official-totals.js',
  'assets/own-payroll-row-emission.js',
  'assets/own-payroll-row-emission-program.js',
  'assets/own-payroll-exact.js',
  'assets/native-salary-catalog-model.js',
  'assets/native-salary-file-model.js',
  'assets/native-salary-grid-export.js',
  'assets/native-salary-file-panel.js',
  'assets/payroll-detail-model.js',
  'assets/payroll-detail-selection.js',
  'assets/payroll-detail-panel.js',
  'assets/payroll-document-library.js',
  'assets/payroll-document-batch-model.js',
  'assets/payroll-document-periods.js',
  'assets/payroll-document-catalog-filters.js',
  'assets/payroll-document-batch-panel.js',
  'assets/payroll-document-collection.js',
  'assets/payroll-document-set-pdf.js',
  'assets/payroll-document-export-panel.js',
  'assets/payroll-document-payment-date.js',
  'assets/payroll-document-payment-field.js',
  'assets/payroll-document-batch.css',
  'assets/payroll-document-library-model.js',
  'assets/payroll-document-range.js',
  'assets/payroll-document-library.css',
  'assets/payroll-detail-panel.css',
  'assets/payroll-detail-export.js',
  'assets/action-language.js',
  'assets/action-command-recovery.js',
  'assets/action-calendar-date.js',
  'assets/action-workspace-layout.css',
  'assets/workforce-operations.js',
  'assets/workforce-operations.css',
  'assets/native-employee-contract.js',
  'assets/employment-job-title-contract.js',
  'assets/native-employee-confirmation-model.js',
  'assets/native-roster-model.js',
  'assets/native-roster-export.js',
  'assets/native-roster-ui.js',
  'assets/native-roster.css',
  'assets/native-employee-create.js',
  'assets/native-employee-bulk-model.js',
  'assets/native-employee-bulk.js',
  'assets/payroll-batch-calc-model.js',
  'assets/payroll-batch-calc.js',
  'assets/payroll-batch-calc.css',
  'assets/month-next-step.css',
  'assets/month-next-step.js',
  'assets/native-employee-create.css',
  'assets/native-employment-catalog.js',
  'assets/native-employment-catalog.css',
  'assets/native-employment-catalog-model.js',
  'assets/native-employment-catalog-file-model.js',
  'assets/native-employment-change.js',
  'assets/native-employment-change.css',
  'assets/native-employment-change-model.js',
  'assets/native-employment-change-review.js',
  'assets/native-employment-lifecycle.js',
  'assets/native-employment-lifecycle.css',
  'assets/native-employment-lifecycle-model.js',
  'assets/native-employment-lifecycle-review.js',
  'assets/native-employment-void.js',
  'assets/native-employment-void-model.js',
  'assets/employee-detail-navigation.js',
  'assets/employee-detail-navigation.css',
  'assets/workspace-quickbar.js',
  'assets/employee-payroll-chart.js',
  'assets/workspace-quickbar.css',
  'assets/payroll-novelty-amount-policy.js',
  'assets/clock-dashboard-zip.js',
  'assets/clock-dashboard-export.js',
  'assets/clock-dashboard-model.js',
  'assets/clock-dashboard.css',
  'assets/pm10-reception.css',
  'assets/pm10-reception.js',
  'assets/clock-dashboard.js',
  'assets/attendance-clock-operations.css',
  'assets/attendance-clock-operations.js',
  'assets/attendance-connector-admin.js',
  'assets/time-exceptions-panel.js',
  'assets/time-exceptions.css',
  'assets/internal-guide.js',
  'assets/liquidaciones-menu.js',
  'assets/liquidaciones-menu.css',
  'juridica-registro.html',
  'assets/legal-registry-model.js',
  'assets/legal-documentary-review.js',
  'assets/legal-documentary-panel.js',
  'assets/legal-registry.css',
  'assets/legal-pdf-text-model.js',
  'assets/document-reader-model.js',
  'assets/document-reader-source.js',
  'assets/document-ocr-client.js',
  'assets/legal-pdf-text-worker.js',
  'assets/legal-registry-entry-card.css',
  'assets/work-area-model.js',
  'assets/work-area-menu.js',
  'assets/work-area-usage.js',
  'assets/reason-defaults.js',
  'assets/work-area-menu.css',
  'assets/internal-work-today.js',
  'assets/internal-work-today-sections.css',
  'assets/municontrol-enterprise.css',
  'assets/fonts/inter-latin-opsz-normal.woff2',
  'assets/fonts/inter-LICENSE.txt',
  'assets/brand/municontrol-mark.svg',
  'assets/brand/logo-horizontal.svg',
  'assets/brand/logo-horizontal-inverse.svg',
  'assets/brand/avatar.svg',
  'assets/brand/municontrol-social-card-v1.png',
  'assets/identity-security.css',
  'assets/product-guidance.js',
  'assets/mendoza-title-vi.js',
  'assets/junin-budget-2026.js',
  'assets/junin-tardiness-policy.js',
  'assets/payroll-formula-linter.js',
  'assets/grh-source-preview.js',
  'assets/grh-backup-review-model.js',
  'assets/grh-core-review-model.js',
  'assets/grh-successor-review-model.js',
  'assets/grh-successor-review-ui.js',
  'assets/grh-curated-review-model.js',
  'assets/grh-employee-source-facts.js',
  'assets/grh-curated-review-ui.js',
  'assets/grh-backup-review.js',
  'assets/grh-backup-review.css',
  'assets/payroll-post-close-exporter.js',
  'assets/payroll-post-close-reconciler.js',
  'assets/own-cajas-profiles.js',
  'assets/own-cajas-zip-core.js',
  'assets/own-cajas-zip-worker.js',
  'assets/own-cajas-xml-reader.js',
  'assets/own-cajas-control-model.js',
  'assets/own-cajas-control-factory.js',
  'assets/own-cajas-api-client.js',
  'assets/own-cajas-panel-view.js',
  'assets/own-cajas-panel.js',
  'assets/own-cajas-panel.css',
  'assets/own-cajas-response.js',
  'assets/vendor/fflate-0.8.3.min.js',
  'assets/vendor/fflate-0.8.3-LICENSE.txt',
  'assets/payroll-control-import-workflow.js',
  'assets/payroll-reprocessing-workflow.js',
  'assets/payroll-art-report.js',
  'assets/payroll-art-report-exporter.js',
  'assets/payroll-art-report-workbench.js',
  'assets/payroll-bank-fixed-width-profiles.js',
  'assets/payroll-bank-report-workbench.js',
  'assets/payroll-transfers-var-review.js',
  'assets/payroll-health-fixed-width.js',
  'assets/payroll-health-fixed-width-workbench.js',
  'assets/payroll-schooling-report.js',
  'assets/payroll-schooling-report-workbench.js',
  'assets/family-schooling-model.js',
  'assets/family-schooling-export.js',
  'assets/family-schooling.js',
  'assets/family-schooling-photo.js',
  'assets/family-schooling-review-model.js',
  'assets/family-schooling-review-export.js',
  'assets/family-schooling-review.js',
  'assets/family-schooling-reading-model.js',
  'assets/family-schooling-reading.js',
  'assets/family-schooling.css',
  'assets/payroll-monthly-summary-model.js',
  'assets/payroll-monthly-summary-export.js',
  'assets/payroll-monthly-summary.js',
  'assets/payroll-monthly-summary.css',
  'assets/payroll-f931-prevalidator.js',
  'assets/payroll-f931-workbench.js',
  'assets/payroll-bank-control-xlsx-adapter.js',
  'assets/payroll-bank-control-xlsx-worker.js',
  'assets/monthly-close-jurisdiction-xlsx-adapter.js',
  'assets/monthly-close-jurisdiction-xlsx-worker.js',
  'assets/payroll-concept-breakdown-exporter.js',
  'assets/monthly-close-grh-summary-adapter.js',
  'assets/monthly-close-grh-summary-worker.js',
  'assets/monthly-close-local-precheck.js',
  'assets/payroll-monthly-close-approved-report.js',
  'assets/payroll-monthly-close-workflow.js',
  'assets/payroll-novelty-exporter.js',
  'assets/payroll-novelty-xlsx-exporter.js',
  'assets/payroll-novelty-workbench.js',
  'assets/payroll-novelty-batch-hint.js',
  'assets/payroll-novelty-txt.js',
  'assets/payroll-novelty-txt-panel.js',
  'assets/payroll-native-monthly-model.js',
  'assets/payroll-native-monthly-review.js',
  'assets/payroll-native-monthly-review.css',
  'assets/own-payroll-novelties-model.js',
  'assets/own-payroll-novelties-panel.js',
  'assets/own-payroll-novelty-import-review.js',
  'assets/own-payroll-novelties-extra.js', 'assets/grh-cost-centers.js', 'assets/code-name-help.js', 'assets/money-entry.js', 'assets/payroll-grh-import-concept-help.js',
  'assets/grh-entity-formats.js',
  'assets/grh-concept-dictionary.js',
  'assets/section-tabs.js',
  'assets/task-grid.js',
  'assets/task-grid.css',
  'assets/action-ack.js',
  'assets/action-ack.css',
  'assets/section-tabs.css',
  'assets/novedades-tabs.js',
  'assets/page-tabs.js',
  'assets/role-label.js',
  'assets/qr-encode.js',
  'assets/list-pager.js',
  'assets/text-tidy.js',
  'assets/approvals-inbox-model.js',
  'assets/approvals-inbox.js',
  'assets/approvals-quick.js',
  'assets/card-plain.js',
  'assets/sac-prepare-model.js',
  'assets/sac-prepare-panel.js',
  'assets/docentes-enable-panel.js',
  'assets/program-rule-fixes.js',
  'assets/payroll-month-guide.js',
  'assets/sac-program-compose.js',
  'assets/docentes-2026-11-data.js',
  'assets/docentes-row-emission.js',
  'assets/diciembre-2026-compose.js',
  'assets/diciembre-2026-panel.js',
  'assets/grh-coexistence-compose.js',
  'assets/grh-coexistence-panel.js',
  'assets/own-program-proposal-parts.js',
  'assets/arraigo-garantia-compose.js',
  'assets/arraigo-garantia-panel.js',
  'assets/month-prepare.js',
  'assets/own-seniority-year-end.js',
  'assets/attendance-month-calc.js',
  'assets/attendance-month-calc-model.js',
  'assets/attendance-month-calc.css',
  'assets/attendance-dedication-panel.js',
  'assets/dedication-inbox.js',
  'assets/dedication-inbox.css',
  'assets/attendance-dedication-model.js',
  'assets/attendance-dedication.css',
  'assets/payroll-analytics-page.js',
  'assets/workforce-analytics-page.js',
  'assets/payroll-analytics-model.js',
  'assets/payroll-analytics.css',
  // Simulador de paritaria, alertas calculadas y Tablero del Intendente (sólo lectura).
  'assets/paritaria-sim-model.js',
  'assets/paritaria-sim-panel.js',
  'assets/paritaria-sim-export.js',
  'assets/paritaria-sim.css',
  'assets/smart-alerts-model.js',
  'assets/smart-alerts-reader.js',
  'assets/mayor-dashboard-model.js',
  'assets/mayor-dashboard-page.js',
  'assets/mayor-dashboard.css',
  'tablero-intendente.html',
  'assets/approvals-inbox.css',
  'assets/own-payroll-novelties-panel.css',
  'assets/payroll-monthly-decisions.js',
  'assets/payroll-monthly-decisions-model.js',
  'assets/payroll-monthly-decisions.css',
  'assets/payroll-monthly-annul.js',
  'assets/payroll-monthly-annul-model.js',
  'assets/payroll-monthly-annul.css',
  'assets/payroll-monthly-correction.js',
  'assets/payroll-monthly-correction-model.js',
  'assets/payroll-monthly-correction.css',
  'assets/payroll-fixed-novelties.js',
  'assets/payroll-fixed-bulk-model.js',
  'assets/spreadsheet-table-intake.js',
  'assets/payroll-fixed-novelties-model.js',
  'assets/payroll-operator-identity.js',
  'assets/payroll-fixed-concepts.js',
  'assets/payroll-fixed-groups-model.js',
  'assets/payroll-fixed-novelties-export.js',
  'assets/payroll-junin-638.js',
  'assets/payroll-junin-638-review.js',
  'assets/payroll-fixed-novelties.css',
  'assets/payroll-novelty-legajo-list.js',
  'assets/payroll-novelty-legajo-list.css',
  'assets/payroll-novelty-sheet.js',
  'assets/attendance-preparte-panel.js',
  'assets/attendance-preparte-model.js',
  'assets/attendance-tardiness-model.js',
  'assets/attendance-preparte-export.js',
  'assets/attendance-preparte.css',
  'assets/payroll-novelty-sheet-model.js',
  'assets/payroll-novelty-sheet.css',
  'assets/payroll-novelty-review.js',
  'assets/payroll-novelty-review-panel.js',
  'assets/payroll-novelty-review.css',
  'assets/rrhh-report-pack.js',
  'datos-personales.html',
  'friendly-data.json'
];
const vendorFiles = [
  {
    source: 'node_modules/read-excel-file/bundle/read-excel-file.min.js',
    destination: 'assets/vendor/read-excel-file.min.js',
  },
  {
    source: 'node_modules/read-excel-file/LICENSE',
    destination: 'assets/vendor/read-excel-file.LICENSE.txt',
  },
  {
    source: 'node_modules/fflate/umd/index.js',
    destination: 'assets/vendor/fflate.min.js',
  },
  {
    source: 'node_modules/fflate/LICENSE',
    destination: 'assets/vendor/fflate.LICENSE.txt',
  },
  // PDF.js publica dos compilaciones de la misma versión. La de `build/` supone el navegador más nuevo: llama sin definirlos
  // a Map.prototype.getOrInsertComputed, Math.sumPrecise, Promise.try o Uint8Array.prototype.toHex, y en un Chrome o Edge
  // desactualizado la lectura de PDF falla entera («getOrInsertComputed is not a function»). La de `legacy/build/` es la que
  // el propio paquete indica para navegadores sin esos métodos: los trae y los define sólo si faltan, en la página y en el
  // worker. Es la que se publica. tests/pdf-reader-old-browsers.test.js lo fija, junto con los verificadores que sirven
  // estos dos archivos desde node_modules en vez de public/.
  {
    source: 'node_modules/pdfjs-dist/legacy/build/pdf.min.mjs',
    destination: 'assets/vendor/pdf.min.mjs',
  },
  {
    source: 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    destination: 'assets/vendor/pdf.worker.min.mjs',
  },
  {
    source: 'node_modules/pdfjs-dist/LICENSE',
    destination: 'assets/vendor/pdfjs-dist.LICENSE.txt',
  },
];
const pwaFiles = [
  'manifest.webmanifest',
  'sw.js',
  'assets/pwa/icon.svg',
  'assets/pwa/icon-180.png',
  'assets/pwa/icon-192.png',
  'assets/pwa/icon-512.png',
  'assets/pwa/icon-maskable-512.png'
];
const publicCacheInputs = [
  'assets/app-routes.js',
  'assets/municontrol-enterprise.css',
  'assets/brand/logo-horizontal.svg',
  'assets/brand/logo-horizontal-inverse.svg',
  'friendly-dashboard.html',
  'modulos.html',
  'reportes-rrhh.html',
  'calidad-datos.html',
  'control-horario-readiness.html',
  'attendance-readiness-evidence.v1.json',
  'control-horario-homologacion.html',
  'attendance-policy-candidates.v1.json',
  'assets/junin-tardiness-policy.js',
  'assets/rrhh-report-pack.js',
  'assets/payroll-schooling-report.js',
  'assets/payroll-schooling-report-workbench.js',
  'assets/payroll-f931-prevalidator.js',
  'assets/payroll-f931-workbench.js',
  'assets/payroll-bank-control-xlsx-adapter.js',
  'assets/payroll-bank-control-xlsx-worker.js',
  'assets/vendor/fflate.min.js',
  'friendly-data.json',
  'manifest.webmanifest',
  'assets/pwa/icon.svg',
  'assets/pwa/icon-180.png',
  'assets/pwa/icon-192.png',
  'assets/pwa/icon-512.png',
  'assets/pwa/icon-maskable-512.png'
];

const normalizeTextForHash = (value) => value.replace(/\r\n?/g, '\n');

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const file of [...shellFiles, ...pwaFiles]) {
  const destination = path.join(output, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(root, file), destination);
}
// La landing pública se copia tal cual: no lleva la identidad ni las herramientas del portal.
for (const file of ['producto.html', 'demo.html', 'vivo.html', 'manuales.html', ...fs.readdirSync(path.join(root, 'assets/landing')).map(name => 'assets/landing/' + name)]) {
  const destination = path.join(output, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(root, file), destination);
}
// Para los buscadores: sólo las páginas públicas del producto. El tablero municipal lleva noindex en vercel.json.
fs.writeFileSync(path.join(output, 'robots.txt'), 'User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://municontrol.com/sitemap.xml\n');
fs.writeFileSync(path.join(output, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://municontrol.com/</loc></url><url><loc>https://municontrol.com/demo</loc></url><url><loc>https://municontrol.com/vivo</loc></url><url><loc>https://municontrol.com/guias</loc></url></urlset>\n');
for (const file of vendorFiles) {
  const destination = path.join(output, file.destination);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(root, file.source), destination);
}

// Restore the verified identity using content-addressed icon URLs; older icon
// URLs may still have a one-year immutable response in a browser cache.
const identityHash = crypto.createHash('sha256');
for (const file of pwaFiles.filter(file => file.startsWith('assets/pwa/'))) {
  identityHash.update(file).update(fs.readFileSync(path.join(root, file)));
}
// Accesos que el build suma al menú lateral de cada pantalla (ver más abajo). El Tablero no lleva una sola capacidad: lo
// filtra internal-capability-gate.js con los permisos de su página.
const LEGAL_READ = 'legal.norm.read';
const SIDEBAR_SHORTCUT_LINKS = Object.freeze([
  ['juridica-registro.html', 'Registro normativo', LEGAL_READ],
  ['juridica-registro.html?revision=documental', 'Revisión documental', LEGAL_READ],
  ['internal-legal-matters.html', 'Asuntos jurídicos', LEGAL_READ],
  ['internal-legal-expedients.html', 'Expedientes', LEGAL_READ],
  ['internal-legal-followups.html', 'Agenda de seguimientos', LEGAL_READ],
  ['internal-legal-contracts.html', 'Contratos', LEGAL_READ],
  ['internal-legal-contract-obligations.html', 'Obligaciones contractuales', LEGAL_READ],
  ['internal-legal-contract-agenda.html', 'Agenda contractual', LEGAL_READ],
  ['internal-legal-norm-relations.html', 'Relaciones entre normas', LEGAL_READ],
  ['internal-legal-coordination.html', 'Coordinación jurídica', LEGAL_READ],
  ['internal-legal-alert-center.html', 'Centro de alertas jurídicas', LEGAL_READ],
  ['tablero-intendente.html', 'Tablero del Intendente', ''],
  ['tablero-intendente.html#alertas', 'Alertas', ''],
]);
const identityVersion = `identity-${identityHash.digest('hex').slice(0, 12)}`;
for (const file of pwaFiles.filter(file => file.startsWith('assets/pwa/'))) {
  const destination = path.join(output, file.replace('assets/pwa/', `assets/pwa/${identityVersion}/`));
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(path.join(root, file), destination);
}
for (const file of [...shellFiles.filter(file => file.endsWith('.html')), 'manifest.webmanifest', 'sw.js', 'assets/municontrol-enterprise.css']) {
  const destination = path.join(output, file), original = fs.readFileSync(destination, 'utf8');
  const branded = file.endsWith('.html') ? applyFriendlySocialMetadata(applyFriendlyPwaIdentity(original.replaceAll('MuniControl Friendly', 'MuniControl').replaceAll('Friendly · Junín, Mendoza', 'Municipalidad de Junín, Mendoza').replaceAll('Friendly · Junín', 'Junín, Mendoza · Uso interno'))) : original;
  const withGate = file.endsWith('.html') && /<aside\b[^>]*class="[^"]*\bsidebar\b/.test(branded) && !['administracion-plataforma.html','friendly-dashboard.html'].includes(file) && !branded.includes('internal-capability-gate.js')
    ? branded.replace('</head>', '<script src="/assets/internal-capability-gate.js"></script></head>') : branded;
  // Multi-select helpers keep native visibility and each panel's lifecycle handling intact.
  const withShellUx = file.endsWith('.html') && /<aside\b[^>]*class="[^"]*\bsidebar\b/.test(withGate) && !withGate.includes('internal-shell-ux.js')
    ? withGate.replace('</head>', '<script src="/assets/mc-activity-bar.js"></script><script src="/assets/internal-shell-ux.js"></script></head>') : withGate;
  const navigable = file.endsWith('.html') && /<aside\b[^>]*class="[^"]*\bsidebar\b/.test(withShellUx)
    ? withShellUx.replace('</head>', '<link rel="stylesheet" href="/assets/liquidaciones-menu.css"><script type="module" src="/assets/liquidaciones-menu.js"></script><link rel="stylesheet" href="/assets/work-area-menu.css"><script type="module" src="/assets/work-area-menu.js"></script><link rel="stylesheet" href="/assets/work-progress.css"><script type="module" src="/assets/work-progress.js"></script><link rel="stylesheet" href="/assets/date-field.css"><script type="module" src="/assets/date-field.js"></script><link rel="stylesheet" href="/assets/approvals-drawer.css"><script type="module" src="/assets/approvals-drawer.js"></script></head>') : withShellUx;
  // Menú lateral: accesos directos a Jurídica y Legislativa y al Tablero del Intendente (Reportes y control). Cada
  // acceso lleva el permiso de su pantalla (el menú lo oculta a quien no lo tiene) y no se repite si la página ya lo trae.
  const sidebarLinked = file.endsWith('.html') && /<aside\b[^>]*class="[^"]*\bsidebar\b/.test(navigable) && !['friendly-dashboard.html','administracion-plataforma.html'].includes(file)
    ? navigable.replace('</aside>', () => {
      const aside = navigable.match(/<aside\b[\s\S]*?<\/aside>/)?.[0] || '';
      return SIDEBAR_SHORTCUT_LINKS.filter(([href]) => !aside.includes('href="' + href + '"')).map(([href, label, capability]) =>
        `<a class="nav-button" href="${href}"${capability ? ` data-any-capability="${capability}" data-requires-any-capability="${capability}"` : ''}><span>${label}</span></a>`).join('') + '</aside>';
    }) : navigable;
  const legalLinked = sidebarLinked;
  // The interface typeface ships with the app (no third-party font host); preload it where the shared stylesheet is used.
  const withFont = file.endsWith('.html') && legalLinked.includes('municontrol-enterprise.css') && !legalLinked.includes('inter-latin-opsz-normal.woff2')
    ? legalLinked.replace('</head>', '<link rel="preload" href="/assets/fonts/inter-latin-opsz-normal.woff2" as="font" type="font/woff2" crossorigin></head>') : legalLinked;
  // Barra de progreso compartida en toda pantalla de la aplicación (también las que no tienen menú lateral, como los
  // documentos del expediente): sin ella, una operación larga parece colgada.
  const withProgress = file.endsWith('.html') && !['login.html', 'activar-cuenta.html', 'seguridad-cuenta.html'].includes(file) && withFont.includes('</head>') && !withFont.includes('work-progress.js')
    ? withFont.replace('</head>', (withFont.includes('mc-activity-bar.js') ? '' : '<script src="/assets/mc-activity-bar.js"></script>') + '<link rel="stylesheet" href="/assets/work-progress.css"><script type="module" src="/assets/work-progress.js"></script><link rel="stylesheet" href="/assets/date-field.css"><script type="module" src="/assets/date-field.js"></script></head>') : withFont;
  const routed = file.endsWith('.html') ? applyCleanRouteLinks(withProgress, file) : withProgress;
  fs.writeFileSync(destination, routed.replaceAll('assets/pwa/', `assets/pwa/${identityVersion}/`).replaceAll('url("pwa/', `url("pwa/${identityVersion}/`));
}

await buildLegalRegistry(root, output);
await buildReactIslands(root, output);
await buildLeaveRulesIsland(root, output);
const charts = await buildCharts(root, output);
console.log(`MuniControl charts: ${(charts.gzipBytes / 1024).toFixed(1)} KB gzip, loaded on demand.`);
buildClockFleet(root, output);
buildDocumentReader(root, output);

// Cold first visits (phones, new PCs) used to discover the module graph one import level at a time: Novedades chains
// up to 11 levels and Nómina 15. Each page now announces every statically imported module up front with
// <link rel="modulepreload">, so the browser fetches them in parallel. Nothing extra executes: dynamic import() stays lazy.
addModulePreloads(output);

const versionHash = crypto.createHash('sha256');
for (const file of publicCacheInputs) {
  versionHash.update(file);
  versionHash.update('\0');
  versionHash.update(normalizeTextForHash(fs.readFileSync(path.join(output, file), 'utf8')));
  versionHash.update('\0');
}
const swOutput = path.join(output, 'sw.js');
const swTemplate = fs.readFileSync(swOutput, 'utf8');
const versionToken = '__PWA_CACHE_VERSION__';
if (!swTemplate.includes(versionToken)) {
  throw new Error(`Service worker sin token de versión ${versionToken}.`);
}
versionHash.update(normalizeTextForHash(swTemplate.replaceAll(versionToken, '')));
const cacheVersion = `build-${versionHash.digest('hex').slice(0, 16)}`;
fs.writeFileSync(swOutput, swTemplate.replaceAll(versionToken, cacheVersion));

buildReleaseIdentity(root, output);
publishStagedOutput(output, publishedOutput);
console.log(`Friendly static shell built (PWA ${cacheVersion}).`);

// Optional owner-approved operation runs only after the full build succeeds.
if(process.env.MC_EMAIL_FACTOR_PROVISION_EVENT){
  const {approvedEmailFactorBuildStep}=await import("./complete-approved-email-factor.mjs");
  await approvedEmailFactorBuildStep();
}

function applyCleanRouteLinks(html, file) {
  const routes = globalThis.MuniControlRoutes;
  const base = 'https://municontrol.invalid/' + file;
  // Only a page's own fixed login return is replaced. Authentication commands,
  // destinations to other pages and the context allowlist remain source-owned.
  const returnExpression = 'window.MuniControlRoutes.loginHref(window.location.href, window.location.href)';
  const withReturns = html.replace(/(<script\b(?![^>]*\bsrc\s*=)[^>]*>)([\s\S]*?)(<\/script>)/gi, (_, open, source, close) => {
    const ownReturn = 'login.html?next=' + file;
    let routed = source.replaceAll("'" + ownReturn + "'", returnExpression).replaceAll('"' + ownReturn + '"', returnExpression);
    routed = routed.replaceAll("'login.html?next='", "'/acceso?next='").replaceAll('"login.html?next="', '"/acceso?next="');
    routed = routed.replaceAll("'login.html'", "'/acceso'").replaceAll('"login.html"', '"/acceso"');
    if (file === 'internal-dashboard.html') routed = routed.replace("'internal-dashboard.html' + window.location.hash", 'window.location.pathname + window.location.search + window.location.hash');
    return open + routed + close;
  });
  const linked = withReturns.replace(/(<a\b[^>]*?\bhref\s*=\s*)(["'])([^"']*)\2/gi, (_, prefix, quote, href) => prefix + quote + routes.canonicalHref(href, base) + quote);
  return linked.includes('src="/assets/app-routes.js"') ? linked : linked.replace(/<head([^>]*)>/i, '<head$1>\n  <script src="/assets/app-routes.js"></script>');
}

function addModulePreloads(outputRoot) {
  const importPattern = /(?:^|[;\s}])(?:import\s[^'"()]*?from\s*|import\s*|export\s[^'"()]*?from\s*)(['"])(\.{0,2}\/[^'"?#]+\.js)\1/g;
  const cache = new Map();
  const importsOf = file => {
    if (cache.has(file)) return cache.get(file);
    let source = '';
    try { source = fs.readFileSync(file, 'utf8'); } catch { cache.set(file, []); return []; }
    const found = [];
    for (const match of source.matchAll(importPattern)) found.push(path.resolve(path.dirname(file), match[2]));
    cache.set(file, found);
    return found;
  };
  for (const page of fs.readdirSync(outputRoot).filter(name => name.endsWith('.html'))) {
    const pagePath = path.join(outputRoot, page);
    const html = fs.readFileSync(pagePath, 'utf8');
    if (html.includes('rel="modulepreload"')) continue;
    const entries = [];
    for (const match of html.matchAll(/<script\b[^>]*\btype=["']module["'][^>]*\bsrc=["']([^"'?#]+\.js)["'][^>]*>/gi)) entries.push(match[1]);
    for (const match of html.matchAll(/<script\b[^>]*\btype=["']module["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      for (const inner of match[1].matchAll(importPattern)) entries.push(inner[2]);
    }
    const seen = new Set();
    const queue = entries.map(entry => path.resolve(outputRoot, entry.replace(/^\//, '')));
    while (queue.length) {
      const file = queue.shift();
      if (seen.has(file) || !file.startsWith(outputRoot + path.sep) || !fs.existsSync(file)) continue;
      seen.add(file);
      queue.push(...importsOf(file));
    }
    const hrefs = [...seen].map(file => '/' + path.relative(outputRoot, file).split(path.sep).join('/')).sort().slice(0, 300);
    if (!hrefs.length) continue;
    const links = hrefs.map(href => `<link rel="modulepreload" href="${href}">`).join('');
    fs.writeFileSync(pagePath, html.replace('</head>', links + '</head>'));
  }
}

// Pasa lo armado a public/: reemplaza cada archivo de una vez, y después quita lo que ya no forma parte del sitio.
function publishStagedOutput(staging, target) {
  const walk = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full, base) : [path.relative(base, full)];
  });
  const staged = walk(staging);
  fs.mkdirSync(target, { recursive: true });
  for (const file of staged) {
    const destination = path.join(target, file);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const temporary = destination + '.staging-' + process.pid;
    fs.copyFileSync(path.join(staging, file), temporary);
    fs.renameSync(temporary, destination);
  }
  const keep = new Set(staged);
  for (const file of walk(target)) if (!keep.has(file)) fs.rmSync(path.join(target, file), { force: true });
  const prune = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) if (entry.isDirectory()) prune(path.join(dir, entry.name));
    if (dir !== target && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  };
  prune(target);
  fs.rmSync(staging, { recursive: true, force: true });
}
