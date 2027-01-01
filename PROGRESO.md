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

## Segunda tanda (pedidos de Marcelo vía coordinador)
- [x] Confirmar (Liquidar un convenio): resumen Personas/Bruto/Descuentos/Neto + fecha del cálculo + quién (vos/otra persona) + tabla plegable por persona; botón «Confirmar N personas · neto $X» (batch-confirm-model.js)
- [x] Aviso a quien calculó: lo confirma otra persona, le aparece en su bandeja
- [x] Mes en castellano con selector propio (month-select.js) en Liquidar un convenio y Aprobar todo; el mes se guarda al cambiarlo
- [x] Enlace directo ?periodo&tipo&convenio&tarea=confirmar#calculo: abre Confirmar filtrado y busca solo
- [x] Bandeja y Inicio: tarjetas «Confirmar CONVENIO · mes · neto $X» con «Ir a confirmar» (run-confirm-model/cards/home)
- [x] Bandeja: «Ir a aprobar (N)» y circuitos nuevos Datos familiares y Encuadre del período
- [ ] Diferencia contra GRH en Confirmar: no hay comparativo guardado (se calcula en el momento con lecturas pesadas); queda propuesto
- [ ] Nombre de quien calculó: la API no lo expone (sólo «vos / otra persona» por allowedCommands); requiere cambio de servidor

## Tercera tanda
- [x] date-es.js + date-field.js/.css: campo común es-AR (dd/mm/aaaa, «noviembre de 2026», escribir con o sin barras, calendario, validación), sobre el input original (valor ISO intacto); se carga en todas las páginas (build)
- [x] Buscador lateral: número → «Abrir ficha del legajo N» (/personal?legajo=N)
- [x] tests/date-es.test.js (5), scripts/verify-date-field-browser.mjs (6); verify-native-employment-lifecycle ajustado (mide el campo visible): 13

## Cuarta tanda (prioridad máxima)
- [x] «Para aprobar (N)» fijo arriba en la barra lateral (approvals-drawer.js/.css) + aviso en Inicio; panel con todo lo pendiente (circuitos de Aprobar todo + convenios calculados), «Ver y aprobar» aprueba ahí mismo, «Aprobar todo lo que revisé», «Esperando a otra persona (N)»
- [x] Menú de Liquidaciones en la secuencia del mes (1 Novedades del mes → 2 Familia y datos → 3 Calcular → 4 Confirmar → 5 Cerrar y recibos → 6 Banco y archivos) + «Configuración avanzada» plegada
- [x] «Qué hacés acá» + siguiente paso como botón en cada paso
- [x] verify-approvals-drawer-browser (5); verify-pending-bell-mount ajustado a 10 lecturas (dos circuitos nuevos): 13

## Estado
- Commits: 01302ac (barras + Novedades), 6b38ab0 (Para aprobar, menú por pasos, fechas es-AR, Confirmar con totales), bf4ed4a (etiqueta del campo de fecha)
- Pendiente: diferencia contra GRH en Confirmar (no hay comparativo guardado); nombre de quien calculó (la API no lo expone)
- Verificadores que fallan igual en la base 27fbaf5 (no son de este trabajo): fixed-bulk, legajo-workdays, own-payroll-receipt-month, own-bank-output-period, own-payroll-novelties (pide PG 17/18), pending-bell, work-area-menu, native-salary (se pasa de tiempo)
