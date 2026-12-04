# Rectificación del encuadre de un legajo propio — 104

> Actualización 03/12/2026: ocultar la pestaña ya no retira los datos en el acto. Se retiran sólo si queda oculta más de 15 minutos sin operaciones en curso; ver [PRIVACIDAD_PESTANA_OCULTA_20261203.md](PRIVACIDAD_PESTANA_OCULTA_20261203.md).

Personal puede preparar una corrección de convenio, categoría, sector, repartición y cargo en un legajo creado en MuniControl. Otra persona habilitada compara los valores anteriores y propuestos y decide aprobar o rechazar. Aprobar aplica el encuadre actual; proponer o rechazar conserva el vigente. Este incremento continúa la autonomía de Personal después del catálogo propio 103.

## Alcance y recorrido

Desde Personas, abrir un legajo propio y la sección «Rectificar encuadre». Consultar las opciones vigentes, preparar el cambio, indicar el documento que lo respalda y explicar el motivo. La comparación muestra los cinco campos. Una persona diferente revisa la propuesta; la decisión conserva quién intervino, cuándo y sobre qué versión. La misma persona con otra membresía sigue siendo la autora y no puede autoaprobar.

El cambio se limita al encuadre administrativo actual. No rectifica nombre, DNI/CUIL, jurisdicción, número de legajo, fechas del contrato ni el comprobante original del alta. No cambia importes, fórmulas, conceptos, haberes, novedades, licencias o pagos. No introduce vigencias retroactivas o futuras. No completa baja, reingreso ni el motor salarial; esas etapas mantienen su propio alcance en la matriz de Noelia.

La interfaz identifica el contrato por UUID y vuelve a consultar su identidad, permisos y versiones. Sector corresponde a `organizationId`; Repartición a `sectorCode`, como en el alta existente. La categoría pertenece al convenio seleccionado. Los nombres y códigos se obtienen del catálogo vigente y quedan conservados con la propuesta.

## Conservación y concurrencia

Las propuestas y decisiones son registros inmutables. El contrato cambia únicamente dentro de una aprobación válida, con coincidencia exacta del registro anterior y del registro resultante. La autorización del cambio queda vinculada a la misma transacción de la revisión; no se habilita mediante una variable de sesión ni por presentar un identificador histórico. Una decisión que no aplique exactamente el cambio no puede confirmarse.

La tabla de contratos puede conservar los dos controles históricos publicados por 096. La instalación comprueba su función, propietario, permisos y eventos exactos; los conserva junto con el control nativo. Un control adicional desconocido, incompleto, desactivado o alterado detiene la instalación. La rectificación nativa no habilita eliminar contratos históricos, cambiar su procedencia ni vaciar la tabla.

La revisión de base incorpora el registro completo y su número de revisión: volver a valores anteriores no convierte una propuesta antigua en vigente. Si cambia el encuadre o el catálogo antes de aprobar, se requiere volver a revisar. Rechazar una propuesta desactualizada no aplica sus valores. La recuperación de un envío confirmado devuelve su comprobante original, sin ejecutar otro cambio.

Ante una respuesta perdida, la página conserva temporalmente el mismo contenido y clave de intento, incluso al cerrar y reabrir el legajo en esa página. Primero consulta la confirmación. No guarda estos datos en almacenamiento persistente del navegador. Cambiar de persona o ámbito retira el borrador visible y bloquea el intento; el intento original se conserva y sólo se recupera con el acceso original. Revocar la lectura u ocultar la página retira la información y descarta respuestas tardías. La recuperación de un comprobante requiere lectura autorizada, aunque la persona ya no pueda proponer otra rectificación.

Preparar y decidir exigen revisar expresamente los cinco campos, el motivo y el respaldo. Editarlos retira esa confirmación. Antes del primer envío se releen el acceso, el encuadre, el catálogo y la propuesta completa. El comprobante se contrasta con la propuesta guardada y, al aprobar, con la revisión del encuadre aplicado. Un UUID correcto o una forma JSON válida no bastan para aceptar valores o documentos diferentes. El intento queda intacto cuando la respuesta no se puede verificar.

Se usan las capacidades existentes `employee.record.propose` y `employee.record.approve`, además de `workforce.employee.read`. No se crean usuarios ni se amplían roles. Las escrituras requieren una persona operadora vinculada y una sesión municipal vigente. Las tablas no conceden escritura directa al usuario de aplicación.

## Validación y publicación

El 01/10 SQL104 se instaló con autorización expresa en las bases existentes PG18 y PG17; se verificó su conservación de datos y permisos, sin aplicar rectificaciones nominales. #75 quedó integrada y sus recursos de producción se contrastaron con master `d8efa05436c645162ac5cc055890a425c2f5b481`. El commit revisado pasó CI; cuatro verificaciones posteriores de master se cancelaron durante la instalación de dependencias del navegador y no cuentan como aprobadas. La primera rectificación municipal continúa pendiente.

La consolidación de este circuito retira el padrón propio abierto después de verificar una aprobación, incluso cuando se recupera el comprobante original. No consulta automáticamente ni inicia otro guardado. Conserva los filtros y descarta consultas/descargas en curso; la próxima descarga exige una consulta voluntaria del estado vigente. Proponer o rechazar no emite una aplicación confirmada. Las APIs privadas de las pruebas de navegador se interceptan siempre con fixtures sintéticos.

Fuente reconciliada: `dd8d8cb7cdf51784ffb1ccfe01667971daea71f5`, preparación previa sobre catálogo 103. Se adoptaron sus archivos funcionales concretos y se integraron sobre master `528f902437321ea647627dbf0b1660ce8d689824` (#74), conservando las mejoras posteriores. No se fusionó la rama entera ni los frentes rechazados. Este documento describe el circuito y sus gates; no sustituye el recibo del release ni acredita instalación, publicación o una rectificación municipal real.

- Modelo/API: datos cerrados, códigos, identidad y ámbito, permisos, respuestas asociadas al mismo contrato, reintentos y lectura íntegra de solicitudes JSON.
- Navegador: preparar, comparar, aprobar/rechazar, cambios de sesión, respuestas tardías, conservación del borrador, escritorio y móvil. APIs interceptadas con datos sintéticos, sin escrituras municipales.
- PostgreSQL 17/18 descartables: autoridad, revisión independiente, inmutabilidad, aplicación exacta, conflictos, concurrencia, preservación de 067/093/095/101/102/103 y reversión de las pruebas.
- Release: CI del commit exacto antes de Neon; instalación y verificación independiente en PG18 y PG17; preservación de datos municipales y permisos; promoción a master; Vercel correcto y comprobación de recursos publicados.

La primera rectificación real debe corresponder a un pedido municipal verdadero y a su revisión independiente. No se fabrica un legajo, una resolución o una aprobación para completar una prueba.
