# MuniControl en vivo (`/vivo`)

Un municipio **inventado** de 240 personas para mostrar la plataforma completa sin abrir datos de nadie: relojes, licencias, novedades, cálculo (sueldo y aguinaldo), control contra el mes anterior, aprobación por otra persona, recibos, banco y retenciones, asiento, otras liquidaciones (final, ingreso a mitad de mes, retroactivo, complementaria, vacaciones, quincena y bono), paritarias, personas y normas.

- **Qué es real:** el motor. `assets/landing/vivo-modelo.js` llama a `assets/own-payroll-engine.js`, el mismo archivo que usa la plataforma. También lo son los pasos y las reglas de trabajo (quien prepara no aprueba; una novedad sin aprobar no entra; si cambia una novedad, el cálculo se cae).
- **Qué es inventado:** personas, básicos, convenios, porcentajes, normas y bancos. No reproduce ningún formato oficial de banco, F.931 ni ART.
- **No guarda ni envía nada.** Todo pasa en el navegador; al recargar vuelve al principio.
- **Para presentar:** botón «Presentar» o `/vivo?presentar`. Flecha derecha avanza, izquierda vuelve, Escape sale. Son 14 pasos y la pantalla trabaja sola en cada uno.
- **Usuarios:** Pablo prepara, Sofía aprueba, Marta conduce (ve totales; no ve sueldos de nadie).
- **Otras liquidaciones:** `assets/landing/vivo-casos-modelo.js` (reglas de cada caso) y `assets/landing/vivo-casos.js` (pantalla). Cada caso usa el tipo de liquidación que le corresponde en el motor: `final`, `monthly`, `supplementary`, `vacation`, `first_fortnight` y `other`.
- **Preguntá o buscá:** el botón de arriba, Ctrl K o la barra (/). `assets/landing/vivo-preguntas.js` reconoce palabras clave, hace la cuenta con el motor, dice de dónde sale y a qué pantalla ir; `assets/landing/vivo-buscar.js` es el cuadro. No usa inteligencia artificial y lo que se escribe no sale del equipo. Marta recibe totales, nunca nombres ni sueldos. Si no entiende, lo dice. La respuesta se puede escuchar con la voz del propio equipo.
- **Descargas:** recibos en PDF y planillas en Excel salen de `scripts/portada/demo-informes.mjs` (armado en `assets/landing/demo-informes.js`).
- **Pruebas:** `tests/municontrol-vivo.test.js` verifica recibos, explicación de cada renglón, banco, retenciones, asiento, aguinaldo, paritaria y comparación. `tests/municontrol-casos.test.js` verifica las otras liquidaciones y `tests/municontrol-preguntas.test.js` las respuestas y los permisos. `tests/landing-demo.test.js` controla que no se nombre a ningún organismo.
