# Módulo 6.4 · copiar una fórmula propia a varios convenios

> Actualización 03/12/2026: ocultar la pestaña ya no retira los datos en el acto. Se retiran sólo si queda oculta más de 15 minutos sin operaciones en curso; ver [PRIVACIDAD_PESTANA_OCULTA_20261203.md](PRIVACIDAD_PESTANA_OCULTA_20261203.md).

El módulo 6 original pide evitar repetir un cambio de fórmula convenio por convenio, por ejemplo para seguros o un bono fijo. Este recorrido trabaja con una regla declarada en el programa propio de MuniControl. Las expresiones archivadas de GRH requieren su homologación separada; no se traducen ni activan por esta copia.

En Nómina → Reglas de cálculo → Preparar reglas, abrir **Copiar una fórmula a varios convenios**:

1. Elegir la regla exacta de origen: concepto, convenio, inicio y tipos de liquidación.
2. Marcar los destinos del catálogo aprobado. El origen no puede ser destino.
3. Declarar inicio, fin opcional, respaldo y tratamiento del historial. Agregar requiere ausencia de superposición. Cerrar la anterior exige una única regla previa, los mismos tipos y un inicio posterior; conserva la regla anterior hasta el mes previo y agrega otra.
4. Revisar la comparación completa de reglas y entradas, incluidos los antecedentes sin cambios y cada cierre de vigencia. Confirmar y aplicar al borrador.
5. Revisar y registrar el programa completo por el circuito existente. Otra persona habilitada decide la propuesta. Aplicar la copia al borrador no registra, aprueba ni calcula.

Se conservan exactamente naturaleza, unidad, expresión, etapas de referencias, tipos y redondeo. Las entradas necesarias se copian; sólo se reutilizan cuando todos sus campos coinciden. Una fuente distinta bloquea y debe revisarse expresamente. Las dependencias no se copian implícitamente: cada destino debe tener sus reglas y definiciones compatibles durante toda la vigencia. Cualquier error impide el conjunto entero; no se recortan destinos o reglas para entrar en el límite.

La revisión y aplicación verifican sesión, permiso de preparación y fuentes actuales. Cambiar fechas, destino, fórmula, entradas o precisión invalida la comparación. Ocultar la página, cambiar de tarea, cerrar sesión o retirar acceso elimina la vista privada. El borrador no se guarda en almacenamiento del navegador. Un envío pendiente conserva su cuerpo y clave originales y bloquea nuevas preparaciones.

Se reutilizan el API y los comandos gobernados SQL122; no hay migración, concesión de capacidades ni cambio del motor de cálculo. Las pruebas usan exclusivamente fuentes sintéticas, incluidas retenciones inventadas para QA. Esto completa el recorrido de copia del programa propio, pero no homologa los códigos 88/95, el respaldo final, todas las fórmulas municipales o los diez módulos. Publicación y aceptación municipal se acreditan separadamente en los resultados de verificación.
