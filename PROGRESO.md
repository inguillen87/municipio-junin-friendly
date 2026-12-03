# PROGRESO — claude/progreso (barras de progreso y estado «trabajando»; Novedades «quién hace qué»)

Pedido del dueño 03/12 11:44: barras de progreso para que no parezca colgada.
Pedido extra (coordinador): Novedades — «Tenés N cosas para aprobar», tarjetas de aprobar/preparar distinguibles, botones con nombres distintos, barra con etapa.

## Hecho
- [x] assets/work-progress-bus.js (sin DOM: reportWork/withPageProgress → evento mc:work-progress)
- [x] assets/work-progress-model.js (textos de tiempo, «X de N», aviso por demora, estimado)
- [x] assets/work-progress.js + .css (createWorkProgress, markButtonWorking, installWorkProgress automático)
- [x] mc-activity-bar.js emite mc:api-activity (la barra superior ya existía)
- [x] build-friendly inyecta work-progress en todas las páginas (menos login/activar/seguridad); documentos del expediente a mano
- [x] Ganchos: readSalaryBootstrap (página X de N), ownReadInOrder (lecturas X de N), tandas (tiempo por tanda y estimado)
- [x] Novedades: novelty-approver-model/banner + novelty-roles.css, campanita emite mc:pending-counts, etiquetas de rol, botones «Preparar docentes y aguinaldo» / «Preparar diciembre 2026»
- [x] tests/work-progress.test.js (8), tests/novelty-approver.test.js (2)
- [x] scripts/verify-work-progress-browser.mjs (11), scripts/verify-novelty-roles-browser.mjs (5), verify-payroll-batch-calc-browser (23)

## Pendiente
- [ ] corrida de pruebas relacionadas (/tmp/wpr) y verificadores de navegador de pantallas tocadas tras build
- [ ] barrido de privacidad y commit
