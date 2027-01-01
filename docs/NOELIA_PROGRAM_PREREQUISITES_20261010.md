# Módulo 6: orientación al preparar reglas propias

> Actualización 03/12/2026: ocultar la pestaña ya no retira los datos en el acto. Se retiran sólo si queda oculta más de 15 minutos sin operaciones en curso; ver [PRIVACIDAD_PESTANA_OCULTA_20261203.md](PRIVACIDAD_PESTANA_OCULTA_20261203.md).

La consulta de Reglas de cálculo mostraba revisiones numéricas y controles deshabilitados sin orientar al operador cuando todavía no había maestro salarial aprobado. La pantalla ahora distingue el requisito salarial del acceso de la cuenta y ofrece el siguiente paso dentro del circuito existente.

Desde una respuesta completa verificada se muestran cuatro situaciones:

- Maestro sin revisión aprobada: abrir el maestro salarial propio, preparar conceptos y escalas con sus vigencias y respaldo, y obtener revisión independiente. La edición de reglas queda deshabilitada hasta esa aprobación.
- Maestro aprobado y programa sin aprobar: preparar el conjunto de fórmulas, entradas y unidades para revisión.
- Programa vinculado a otra revisión del maestro: revisar las fuentes con la revisión actual. Se conserva el programa anterior.
- Programa y maestro con la misma versión: mostrar ese vínculo. No certifica elegibilidad salarial ni aceptación municipal; el cálculo conserva sus controles de población, novedades y fuentes.

El permiso de preparación se informa por separado. La interfaz no deduce si una denegación corresponde a un rol o a un vínculo faltante; informa ambos requisitos y conserva la decisión del servidor.

Las propuestas pendientes se cuentan sobre la consulta completa. Se diferencia la cantidad compatible y habilitada para revisión de las propuestas que necesitan otra persona o versiones actualizadas. Un acceso directo abre la revisión completa existente. No selecciona, aprueba ni rechaza propuestas.

Los accesos adicionales se bloquean durante un envío sin confirmar. Ocultar la pantalla, cambiar de tarea o revocar permisos retira la vista. Las respuestas tardías no restituyen datos retirados. La recuperación conserva el cuerpo y la clave originales.

La validación agrega casos del modelo y un recorrido de la página compilada con el handler real y respuestas SQL sintéticas. Revisa las cuatro situaciones, autoridad separada, 71 propuestas, teclado, móvil de 390/320 píxeles, revocación, respuesta tardía y recuperación de un envío. El CI mantiene los recorridos existentes con PostgreSQL 17/18. No hay migración, cambio de permisos, homologación, cálculo municipal ni escritura en las bases productivas en este incremento.

Implementación, pruebas locales, CI, publicación y aceptación municipal se acreditan por separado en el resultado privado del sprint.
