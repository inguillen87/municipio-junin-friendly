# Recibo oficial con firma (pendiente D1) — 03/12/2026

## Qué cambia

- **Nómina → Recibos propios → «Firma del recibo oficial»**: la configuración municipal del **firmante**
  (aclaración y cargo) y la **imagen escaneada de su firma ológrafa**.
- La propone una persona con permiso de **preparar recibos**; queda vigente sólo cuando **otra persona** con permiso de
  **aprobar recibos** la abre, ve la imagen y la aprueba (distinta membresía, persona y correo; lo controla
  PostgreSQL). También puede rechazarla. Una firma vigente se puede **revocar**.
- **Con firma vigente**, los recibos de **emisiones aprobadas** (los que el agente ve como suyos, también en «Mis
  recibos») salen como **«Recibo oficial»**: la firma impresa abajo a la derecha con la aclaración y el cargo, y a la
  izquierda un **sello de control** («firma vigente revisión N, aprobada por … el …», los primeros 16 caracteres de
  la huella SHA-256 de la imagen y «no es firma digital (Ley 25.506)»). Al pie: «RECIBO OFICIAL · FIRMA OLÓGRAFA
  DIGITALIZADA».
- **Sin firma vigente** (o revocada, o con la 309 sin instalar), y siempre en las previas y emisiones sin aprobar, el
  recibo sale como antes: «copia para revisión», **idéntico byte por byte**.
- Ningún importe, concepto, identidad ni leyenda conservada cambia. Las leyendas «Firma digital pendiente» y «No
  acredita firma digital…» se mantienen: son ciertas (la imagen escaneada no es firma digital).

## Cómo se carga la firma

1. Escanear la firma sobre papel blanco y recortarla (PNG o JPEG). La pantalla la convierte en la computadora a
   JPEG (máx. 1200 × 450 px, fondo blanco, sin metadatos, hasta 192 KiB) y muestra cómo se imprimirá.
2. Escribir aclaración, cargo y fundamento; confirmar y registrar. Queda **pendiente**.
3. Otra persona abre «Propuestas» → «Ver propuesta completa», mira la imagen, elige aprobar o rechazar, escribe el
   fundamento, confirma y registra. Al aprobar, la firma queda vigente para los recibos que se descarguen desde ese
   momento (no se modifica ninguna emisión ni su huella).
4. Para cambiar de firmante: proponer una nueva y aprobarla (reemplaza a la anterior). Para volver a copia: revocar.

Si se corta la conexión al registrar, «Consultar el mismo intento» recupera el comprobante (misma clave).

## Piezas

| Pieza | Archivo |
|---|---|
| Registro inmutable, propuesta/decisión/revocación, firma vigente | `scripts/migrations/309-own-receipt-signature.sql` |
| API (`?resource=bootstrap`, `detail&id`, `attempt&key`, `official`, `official&mode=self`; POST `command`) | `api/internal-own-receipt-signature.js`, `lib/internal-own-receipt-signature.js` |
| Contrato compartido (validación, huella, JPEG, presentación oficial, lugar para firma digital) | `assets/own-receipt-signature-model.js` |
| Pantalla | `assets/own-receipt-signature-panel.js` |
| Descarga: pide la firma vigente y arma la presentación | `assets/own-receipt-signature-client.js` (usado por `own-payroll-receipt-panel.js` y `own-payroll-receipt-self.js`) |
| PDF con imagen (ASCIIHex + DCT, una sola vez por archivo) | `assets/own-payroll-receipt-pdf.js` (`presentation.signature`), `assets/payroll-detail-export.js` (`images`), `assets/own-payroll-pdf-kit.js` (`raw`) |

Permisos: no se agregan. Leer y proponer usa `payroll.receipt.prepare`; aprobar, rechazar y revocar usa
`payroll.receipt.approve`; la lectura de la firma vigente para imprimir usa la lectura de recibos de la oficina o
`payroll.receipt.self.read` («Mis recibos»).

## Instalación (migración 309)

Paquete en `perf/gaf-firma/instalador/`: `m309-prod-20261203.sql` (la migración sin cambios, envuelta en una sola
transacción, con la atestación de familias antes y después) e `INSTALAR-309-PRODUCCION.cmd` (controla la huella del
SQL, pide `MC_PROD_DB`, no muestra la conexión). Una segunda ejecución se corta con `M309_ALREADY_INSTALLED` sin
cambiar nada. No modifica funciones existentes; sólo agrega una tabla y doce funciones.

Ensayo en laboratorio PostgreSQL 17 (base con las funciones de producción): dos instalaciones en bases limpias
(código 0, «verificacion 309», atestación `quantity` y `official` completas antes y después) y su repetición
(`M309_ALREADY_INSTALLED`, nada cambia); una base sin un prerrequisito: falla y no queda ningún objeto. Escenario
funcional: propuesta, repetición idempotente, autoaprobación rechazada (`INDEPENDENT_REQUIRED`), firma digital y
huella falsa rechazadas, aprobación por otra persona (revisión 1), lectura vigente en oficina y «Mis recibos»,
registro inmutable, revocación (revisión 2, sin firma vigente). La huella del cuerpo calculada por PostgreSQL es
igual a la del navegador, y los validadores del navegador aceptan las respuestas de PostgreSQL.

## Firma digital con certificado (Ley 25.506): paso futuro, no implementado

Qué queda preparado:

- `kind` en la propuesta: hoy sólo `scanned_holograph`; `digital_certificate` está declarado
  (`OWN_RECEIPT_SIGNATURE_KINDS`) como **no disponible** y PostgreSQL lo rechaza.
- `ownReceiptDigitalSigner` (interfaz prevista `sign({pdfBytes, signerCertificateChain, signingTime}) →
  {pdfBytes, signatureInfo}`): hoy corta la descarga con un mensaje claro; nunca simula una firma.
- La pantalla lo muestra como «paso futuro».

Lo que hará falta decidir e implementar (Ley 25.506 y su reglamentación):

1. Certificado de firma digital de la persona firmante emitido por un **certificador licenciado** (o el de la
   provincia), en token/tarjeta o en un HSM municipal; MuniControl no debe guardar la clave privada.
2. Firma **PAdES** del PDF ya generado (el recibo se arma igual y después se firma), con **sello de tiempo**.
3. Verificación de la cadena y de la revocación del certificado (OCSP/CRL) al firmar, y conservación de la evidencia.
4. Decidir si se firma cada recibo o un lote, y quién lo dispara (una firma por emisión aprobada es lo natural).
5. Cambiar las leyendas «Firma digital pendiente» junto con el estado conservado de la emisión (`signatureState`).

## Pruebas

- `node --test tests/own-receipt-signature.test.js tests/own-payroll-receipt-presentation.test.js`
- `node scripts/verify-own-receipt-signature-browser.mjs` (12 comprobaciones con API simulada en memoria).
- Recibos existentes sin cambios: `verify-own-payroll-receipt-month-browser.mjs` (19) y
  `verify-own-payroll-receipt-types-browser.mjs` (116) pasan.
