# Revisión de novedades del cálculo propio

> Actualización 03/12/2026: ocultar la pestaña ya no retira los datos en el acto. Se retiran sólo si queda oculta más de 15 minutos sin operaciones en curso; ver [PRIVACIDAD_PESTANA_OCULTA_20261203.md](PRIVACIDAD_PESTANA_OCULTA_20261203.md).

En **Nómina → Calcular**, consultá el intento conservado y elegí **Revisar incidencias de la captura**. La revisión incluye todas sus novedades mensuales y fijas del alcance elegido. Legajo, convenio, concepto, lote y fila permiten localizar la corrección; las fijas se identifican expresamente sin fila de archivo.

La pantalla identifica novedades sin entrada utilizada por una regla vigente, importe o unidades requeridos ausentes, varias fuentes donde la regla exige una sola, ajustes de otro período, modo forzado y vigencias parciales. No ejecuta expresiones, convierte unidades ni calcula importes. No comprueba los valores de escalas/parámetros, su norma municipal, todas las condiciones del motor o la elegibilidad fiscal. Una revisión sin observaciones no significa que el cálculo completo esté homologado.

**Descargar incidencias sin datos personales CSV** es voluntario. Incluye todas las incidencias aunque haya búsqueda o varias páginas. Sus columnas son origen, lote dentro de la captura, fila de lote, concepto, estado y acción sugerida. No contiene legajo, nombre, documento, identificadores, importes, textos libres ni contenido del TXT. Si no hay observaciones, conserva sólo el encabezado, sin inventar registros de error.

Cada consulta y descarga comprueba otra vez la sesión y recupera el mismo intento mediante las lecturas privadas existentes. Ocultar la página, cambiar de tarea o cuenta, cerrar sesión o retirar acceso elimina la vista. Una respuesta tardía no vuelve a mostrarla. La captura se conserva sin modificar su cuerpo, clave, versión de motor ni resultado. Corregir una fuente posterior no sustituye las fuentes congeladas de ese intento. Reintentar el cálculo sigue siendo una acción expresa.

El control se prueba con fuentes aprobadas sintéticas, API real y PostgreSQL aislado. Su publicación técnica se informa separada de la adopción del padrón municipal, homologación salarial y aceptación real de Noelia. No requiere nuevas API, tablas, instalaciones SQL o permisos.
