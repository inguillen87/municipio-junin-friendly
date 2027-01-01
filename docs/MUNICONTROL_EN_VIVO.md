# MuniControl en vivo (`/vivo`)

Un municipio **inventado** de 240 personas para mostrar la plataforma completa sin abrir datos de nadie: relojes, licencias, novedades, cálculo, control contra el mes anterior, aprobación por otra persona, recibos, banco y retenciones, asiento, otras liquidaciones (retroactivo, aguinaldo, vacaciones, bono y baja), paritarias, personas y normas.

- **Qué es real:** el motor. `assets/landing/vivo-modelo.js` llama a `assets/own-payroll-engine.js`, el mismo archivo que usa la plataforma. También lo son los pasos y las reglas de trabajo (quien prepara no aprueba; una novedad sin aprobar no entra; si cambia una novedad, el cálculo se cae).
- **Qué es inventado:** personas, básicos, convenios, porcentajes, normas y bancos. No reproduce ningún formato oficial de banco, F.931 ni ART.
- **No guarda ni envía nada.** Todo pasa en el navegador; al recargar vuelve al principio.
- **Para presentar:** botón «Presentar» o `/vivo?presentar`. Flecha derecha avanza, izquierda vuelve, Escape sale. Son 14 pasos y la pantalla trabaja sola en cada uno. Entra completa en proyectores de 1280×720 y 1366×768.
- **Otras liquidaciones** (`assets/landing/vivo-otras.js`): cada una se arma para todos, por convenio, por sector o para una persona; la prepara Pablo y la aprueba Sofía. No deja pagar dos veces lo mismo a la misma gente. Una vez cerrada tiene sus recibos, su planilla de banco y su asiento, que se eligen desde esas pantallas.
  - *Retroactivo:* vuelve a liquidar hasta tres meses pagados con el básico nuevo y paga sólo la diferencia.
  - *Baja:* días trabajados (sueldo ÷ 30), aguinaldo proporcional (mejor sueldo ÷ 360 × días del semestre) y vacaciones no gozadas (sueldo ÷ 25, sin descuentos). Meses de 30 días. Son reglas de ejemplo: no reemplazan la norma de cada municipio.
  - *Vacaciones:* la diferencia entre el día por 25 y el día por 30.
- **Anular y rehacer:** el sueldo del mes y las otras liquidaciones se anulan con un motivo. La versión anulada queda en el historial, con quién y a qué hora. Con el mes cerrado no se puede cambiar una novedad sin anularlo antes.
- **Usuarios:** Pablo prepara, Sofía aprueba, Marta conduce (ve totales; no ve sueldos de nadie).
- **Descargas:** recibos en PDF y planillas en Excel salen de `scripts/portada/demo-informes.mjs` (armado en `assets/landing/demo-informes.js`).
- **Pruebas:** `tests/municontrol-vivo.test.js` verifica recibos, explicación de cada renglón, banco, retenciones, asiento, aguinaldo, paritaria y comparación. `tests/landing-demo.test.js` controla que no se nombre a ningún organismo.
