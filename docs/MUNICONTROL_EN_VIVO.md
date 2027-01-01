# MuniControl en vivo (`/vivo`)

Un municipio **inventado** de 240 personas para mostrar la plataforma completa sin abrir datos de nadie: relojes, licencias, novedades, cálculo (sueldo y aguinaldo), control contra el mes anterior, aprobación por otra persona, recibos, banco y retenciones, asiento, retroactivo de un aumento, altas y bajas con liquidación final, paritarias, personas y normas. Y el otro lado: la cuenta de quien trabaja, con su recibo y sus licencias.

- **Qué es real:** el motor. `assets/landing/vivo-modelo.js` llama a `assets/own-payroll-engine.js`, el mismo archivo que usa la plataforma. También lo son los pasos y las reglas de trabajo (quien prepara no aprueba; una novedad sin aprobar no entra; si cambia una novedad, el cálculo se cae).
- **Qué es inventado:** personas, básicos, convenios, porcentajes, normas y bancos. No reproduce ningún formato oficial de banco, F.931 ni ART.
- **No guarda ni envía nada.** Todo pasa en el navegador; al recargar vuelve al principio.
- **Para presentar:** botón «Presentar» o `/vivo?presentar`. Flecha derecha avanza, izquierda vuelve, Escape sale. Son 15 pasos y la pantalla trabaja sola en cada uno.
- **Usuarios:** Pablo prepara, Sofía aprueba, Marta conduce (ve totales; no ve sueldos de nadie). Carla trabaja ahí: ve su recibo y sus licencias, nada más. Lo que Carla manda aparece en Licencias para Pablo, y lo que Pablo decide se ve en el teléfono y en el sueldo.
- **El mes y los días:** hasta el 14 se muestra el mes anterior, así las marcas de ejemplo son siempre días hábiles que ya pasaron (`mesEnCurso`, `diasHabiles`).
- **«Mi cuenta» no promete de más:** muestra lo que ya existe en Centro de acciones («Mis recibos» y «Mis licencias»). La liquidación final y la suplementaria usan los tipos `final` y `supplementary` del motor; los divisores (30, 25 y 180) son de ejemplo, no una norma. Pantallas en `assets/landing/vivo-mas.js`.
- **Descargas:** recibos en PDF y planillas en Excel salen de `scripts/portada/demo-informes.mjs` (armado en `assets/landing/demo-informes.js`).
- **Pruebas:** `tests/municontrol-vivo.test.js` verifica recibos, explicación de cada renglón, banco, retenciones, asiento, aguinaldo, paritaria y comparación. `tests/landing-demo.test.js` controla que no se nombre a ningún organismo.
