# Resumen de nómina propia

> Actualización 03/12/2026: ocultar la pestaña ya no retira los datos en el acto. Se retiran sólo si queda oculta más de 15 minutos sin operaciones en curso; ver [PRIVACIDAD_PESTANA_OCULTA_20261203.md](PRIVACIDAD_PESTANA_OCULTA_20261203.md).

En **Nómina → Resumen**, elegir **Consultar corridas propias**. La consulta muestra todos los cálculos guardados que devuelve la fachada municipal existente. Período y tipo filtran el conjunto completo; la paginación no cambia su cantidad ni su alcance.

Cada tarjeta describe una corrida y cuántos legajos contiene. Un legajo puede figurar en más de una corrida. Estos números no son personas distintas, haberes confirmados, cierres, contabilizaciones ni pagos. Si todavía no hay cálculos propios, la pantalla lo informa y orienta a revisar padrón, reglas aprobadas y novedades antes de calcular.

**Revisar resultado** comprueba nuevamente la sesión, la fuente y todos los metadatos de la tarjeta seleccionada. Luego abre el resultado original en **Confirmar y anular**. Ese acceso no registra decisiones. Si hay una decisión pendiente de comprobar, conserva su cuerpo y clave y pide recuperarla en la tarea original.

La lectura limitada permite consultar metadatos sin habilitar resultados nominales. Ocultar la página, salir de la tarea, cerrar sesión, vencer la sesión o retirar el acceso elimina la vista. Retirar el acceso cancela también una consulta que todavía está comprobando la sesión. Una respuesta tardía no vuelve a mostrarla. Los fallos conservan los filtros para consultar de nuevo; no hay almacenamiento de la vista en el navegador.

Los accesos a preparación, cálculo, cierre, planillas y recibos abren las tareas existentes, con sus controles de autoridad. La advertencia sobre cierre y publicación continúa visible. Las tarjetas de meses del respaldo conservan sus elementos visibles, después del resumen propio, bajo el título Resumen del respaldo incorporado. Su conciliación detallada queda identificada en un desplegable separado. Los encabezados de esas tarjetas permiten acomodar el mes y el estado en líneas separadas en pantallas pequeñas.

Las pruebas usan la página compilada, el handler real y respuestas SQL sintéticas. Cubren varias páginas, filtros completos, fuentes vacías o incompletas, revocación, cambio de ámbito, respuesta tardía, lectura limitada, preservación de una decisión pendiente y móvil de 390/320 píxeles. Implementación, pruebas, publicación y aceptación municipal se acreditan por separado.
