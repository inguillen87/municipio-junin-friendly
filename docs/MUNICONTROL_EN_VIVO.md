# MuniControl en vivo (`/vivo`)

Un municipio **inventado** de 240 personas para mostrar la plataforma completa sin abrir datos de nadie: relojes, licencias, novedades, cálculo (sueldo y aguinaldo), control contra el mes anterior, aprobación por otra persona, recibos, banco y retenciones, asiento, paritarias, personas y normas.

- **Qué es real:** el motor. `assets/landing/vivo-modelo.js` llama a `assets/own-payroll-engine.js`, el mismo archivo que usa la plataforma. También lo son los pasos y las reglas de trabajo (quien prepara no aprueba; una novedad sin aprobar no entra; si cambia una novedad, el cálculo se cae).
- **Qué es inventado:** personas, básicos, convenios, porcentajes, normas y bancos. No reproduce ningún formato oficial de banco, F.931 ni ART.
- **No guarda ni envía nada.** Todo pasa en el navegador; al recargar vuelve al principio.
- **Para presentar:** botón «Presentar» o `/vivo?presentar`. Flecha derecha avanza, izquierda vuelve, Escape sale. Son 15 pasos y la pantalla trabaja sola en cada uno.
- **Usuarios:** Pablo prepara, Sofía aprueba, Marta conduce (ve totales; no ve sueldos de nadie), Rosa trabaja (ve su recibo y pide licencias: le llegan a Pablo y ella ve la respuesta).
- **Lo que no es el sueldo del mes** (`assets/landing/vivo-circuitos.js`, pantallas en `vivo-mas.js`): baja con liquidación final, alta a mitad de mes, retroactivo de paritaria y corrección de un recibo, con los tipos `final` y `supplementary` del motor. Días de vacaciones, divisor 25 y porcentajes son de ejemplo.
- **Presupuesto:** lo votado por sector contra el gasto del año, con o sin la paritaria simulada, y hasta qué mes alcanza.
- **Descargas:** recibos en PDF y planillas en Excel salen de `scripts/portada/demo-informes.mjs` (armado en `assets/landing/demo-informes.js`).
- **Pruebas:** `tests/municontrol-vivo.test.js` verifica recibos, explicación de cada renglón, banco, retenciones, asiento, aguinaldo, paritaria y comparación. `tests/municontrol-circuitos.test.js` verifica a mano la baja, el alta, el retroactivo, la corrección y el presupuesto. `tests/landing-demo.test.js` controla que no se nombre a ningún organismo.
