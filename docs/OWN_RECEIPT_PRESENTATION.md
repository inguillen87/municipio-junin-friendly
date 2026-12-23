# Presentación del recibo propio (sello, firma y datos optativos)

El PDF del recibo propio (`assets/own-payroll-receipt-pdf.js`) sale **por omisión** con el sello
«SIN FIRMA DIGITAL · COPIA PARA REVISIÓN» al pie de cada página y el subtítulo «Recibo propio · copia para revisión».
Eso no cambió: sin opciones, el archivo es idéntico byte por byte al de antes (lo comprueba
`tests/own-payroll-receipt-presentation.test.js`).

Habilitar el recibo como documento oficial —con firma ológrafa sobre el papel o con firma digital— es una **decisión
del municipio**. Cuando se tome, se aplica con la opción `presentation` de `createOwnReceiptPdf` (o de
`ownReceiptPages`), validada por `ownReceiptPresentation`:

| Opción | Por omisión | Qué hace |
|---|---|---|
| `stampText` | `SIN FIRMA DIGITAL · COPIA PARA REVISIÓN` | Texto del sello al pie de cada página. `''` lo quita. Hasta 80 caracteres. |
| `subtitle` | `Recibo propio · copia para revisión` | Renglón bajo «RECIBO DE HABERES». `''` lo quita. |
| `paymentPlace` | `''` (no se imprime) | Lugar de pago; se imprime «Lugar de pago: …» junto a las leyendas de la fecha declarada. |
| `signatureLines` | `[]` (sin renglones) | Hasta dos rótulos, por ejemplo `['Firma del empleador','Firma del agente']`: un renglón para firmar cada uno, al final del recibo. |
| `workedDaysConceptCode` | `null` (no se imprime) | Código del concepto básico (en Junín, `'1'`). Si el recibo v6 conservó su cantidad **en días**, se imprime «Días trabajados». No se completa con 30 ni se deduce de fechas. |
| `signature` | sin firma | Firma vigente **aprobada por otra persona** (migración 309): imagen JPEG, aclaración, cargo y renglones del sello de control. La arma `ownReceiptOfficialPresentation` (`assets/own-receipt-signature-model.js`) sólo para emisiones aprobadas; con ella el recibo sale como «Recibo oficial». Ver `docs/OWN_RECEIPT_SIGNATURE.md`. |

Ejemplo:

```js
await createOwnReceiptPdf(batch,{presentation:{stampText:'ORIGINAL',subtitle:'',paymentPlace:'Tesorería municipal',
  signatureLines:['Firma del empleador','Firma del agente'],workedDaysConceptCode:'1'}});
```

Reglas:

- Ninguna opción toca importes, conceptos, identidad ni las leyendas de origen y huella del cierre.
- Una clave desconocida o un texto inválido cortan la descarga; nada se ignora en silencio.
- **Actualización 03/12/2026 (D1):** las pantallas de recibos pasan **sólo** la presentación que arma la firma vigente aprobada (`assets/own-receipt-signature-client.js`): «Recibo oficial» con firma o, sin firma vigente, el recibo de siempre. Ninguna pantalla tiene un control suelto para cambiar el sello.
- Antes de esa actualización: **ninguna pantalla pasaba estas opciones.** Las pantallas de recibos siguen emitiendo con el sello. Conectarlas a una
  configuración aprobada del municipio (quién la cambia, con qué revisión, desde cuándo rige) queda pendiente de esa
  decisión; no conviene un control suelto en la pantalla que permita a una sola persona quitar el sello.
- Las leyendas «La fecha declarada no acredita pago. Firma digital pendiente.» y «No acredita firma digital, imputación
  ni ejecución de pago.» siguen imprimiéndose: forman parte del estado conservado de la emisión (`signatureState`), no
  de la presentación. Cuando exista un circuito de firma, se cambian junto con ese estado.

## Comparación con el recibo que se imprimía desde el sistema anterior

| Dato del recibo anterior | Recibo propio |
|---|---|
| Municipio, CUIT y domicilio | Sí (emisor conservado en la emisión). |
| Período y fecha de pago | Sí («Fecha de pago declarada»). |
| Neto | Sí, destacado. |
| N.º de legajo, nombre, CUIL | Sí; además DNI. |
| N.º de bono | No existe en MuniControl. En el anterior es legajo + año + mes; el recibo propio identifica con legajo, período, tipo, emisión y huella del cierre. |
| Fecha de ingreso | Sí en recibos v6 («Ingreso»); antes de v6, «Sin dato conservado». |
| Área | No se conserva con la liquidación. |
| Personal (planta permanente, contratado…) | No se conserva; se imprime el código de convenio. |
| Repartición | Código (el nombre no se conserva con la liquidación). |
| Estructura de cargo y cargo | Sí en v6 («Estructura», «Cargo»). |
| Puntos / clase | Sí en v6 («Categoría»). |
| Expediente | No se conserva. |
| Días | Con `workedDaysConceptCode`, si el cálculo conservó la cantidad en días. |
| Haberes y descuentos con código, descripción, cantidad e importe | Sí; separa remunerativos y no remunerativos, y muestra aparte aportes patronales y valores técnicos. |
| Total haberes, total descuentos | Sí, más los totales exactos del cierre. |
| «Sus haberes han sido depositados en: tipo de cuenta, N.º, banco» | «Cuenta de acreditación declarada» con banco, tipo y número **enmascarado** (últimos cuatro), sólo si hay una cuenta aprobada vigente; aclara que no acredita el depósito. |
| Antigüedad | Como en el anterior: la cantidad del concepto de antigüedad, cuando el cálculo la conserva. |
| Firma | El anterior no trae renglón de firma. El propio puede agregarlos con `signatureLines`. |
