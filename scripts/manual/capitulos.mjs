// Contenido del manual de MuniControl. Cada guía es para una función (no para una persona en particular) y reúne
// capítulos; cada paso nombra su captura y lo que hay que hacer, en una o dos frases.
// Capturas: scripts/capture-manual-*.mjs (las de dos cifras y letra, p. ej. «06-total») y
// scripts/capture-manual-escenas.mjs (las que empiezan con el nombre de la escena, p. ej. «para-aprobar-lista»).
// La introducción de cada capítulo es un bloque fijo: «Para qué sirve · Qué hace · Dónde impacta · Qué sigue» (y, si
// corresponde, «Si algo falla»). Se arma desde BLOQUES, al final, para que ningún capítulo quede sin él.
// `video` (opcional) es el nombre de la videoguía que acompaña al capítulo; scripts/manual/armar.mjs no lo usa.

export const GUIAS = [
  {
    id: 'liquidacion', titulo: 'Liquidación de haberes', para: 'Para quien prepara, calcula, confirma, cierra y paga los sueldos del mes.',
    capitulos: [
      { id: 'menu', titulo: 'El mes en seis pasos', video: 'menu-pasos',
        pasos: [
          ['que-queres-hacer-tareas', '«¿Qué querés hacer?»', 'Arriba de Liquidaciones, las tareas del mes en botones grandes: ver cómo va el mes, calcular, confirmar y anular, cerrar, recibos, reportes y banco. Se ve sólo la tarea elegida.'],
          ['que-queres-hacer-confirmar', 'Confirmar y anular, directo', '«Confirmar y anular» abre el asistente ya en Confirmar: elegís el mes y «★ Todos los convenios» y la pantalla busca sola.'],
          ['menu-pasos-pasos', 'Los seis pasos', 'Liquidaciones muestra el mes en el orden del trabajo. Empezá siempre por el paso 1, Novedades del mes.'],
          ['menu-pasos-calcular', 'Abrí un paso', 'Tocá un paso para ver sus tareas. Al abrir otro, el anterior se pliega solo.'],
          ['menu-pasos-avanzada', 'Configuración avanzada', 'Maestro salarial, reglas y parámetros. Viene plegada porque se usa poco y lo cambia quien administra.'],
          ['menu-pasos-buscar', 'Buscá por palabra', 'Escribí lo que querés hacer y tocá el atajo. Enter abre el primero.'],
          ['menu-pasos-celular', 'En el celular', 'El mismo menú, arriba de la pantalla. El buscador funciona igual.'],
        ] },
      { id: 'preparar', titulo: 'Paso 1: preparar el mes', video: null,
        pasos: [
          ['preparar-mes-aguinaldo', 'Preparar el aguinaldo', 'Elegí el aguinaldo y tocá «Ver bases»: la mejor remuneración del semestre y los días, como GRH. Después se cargan las novedades del aguinaldo.'],
          ['preparar-mes-docentes', 'Docentes y aguinaldo', 'Un solo botón, «Preparar docentes y aguinaldo», hace todo lo que falte: las reglas de cálculo docentes y de aguinaldo, los importes del maestro, y la antigüedad, la jornada y la marca docente del mes. Al terminar dice en grande qué sigue: «AHORA: otra persona aprueba en Para aprobar» o «No falta nada: ya se puede calcular». Si te pide volver a tocarlo después de la aprobación, hacelo.'],
          ['preparar-mes-diciembre', 'Preparar diciembre', 'Escala, garantía, bono y aguinaldo de diciembre, un paso por vez. Cada paso lo aprueba otra persona.'],
          ['preparar-mes-arraigo', 'Arraigo y garantía docentes', 'Lo que antes se calculaba en Excel. La garantía provincial usa los mínimos del mes; el arraigo municipal (97) sale del cierre de los jardines y arma el lote del segundo legajo.'],
          ['preparar-mes-convivencia', 'Convivencia con GRH (redondeo)', 'Mientras se liquida en paralelo con GRH, cada concepto se redondea como lo hace GRH y el neto da igual al centavo. Al dejar GRH, se propone apagarla.'],
          ['n01-bandeja', 'La Mayor dedicación que manda Personal', 'Aparece arriba de todo. «Cargar N novedades» arma el lote; si algo no cierra, «Devolver a Personal» con un comentario corto.'],
        ] },
      { id: 'liquidar', titulo: 'Pasos 3, 4 y 5: calcular, confirmar y cerrar, paso a paso', video: 'calcular-confirmar',
        pasos: [
          ['01-tareas', 'Elegí la tarea', 'Calcular, Confirmar, Anular o Cerrar. Si es la primera vez, el botón de arriba a la derecha te muestra cada parte de la pantalla.'],
          ['calcular-confirmar-tandas', 'Elegí el mes y el convenio: la pantalla avanza sola', 'Hasta el día 20 viene elegido el mes anterior. Al elegir el convenio se arman solas las tandas y aparece «Calcular N tandas». No hay que tocar «Armar tandas».'],
          ['03-buscar-persona', 'Dejá afuera a quien no cobra este mes', 'Escribí el apellido o el legajo y tocá la persona en la lista. La pantalla te propone los que no se liquidaron la última vez.'],
          ['calcular-confirmar-progreso', 'Calculá y mirá el avance', 'La barra dice qué tanda va, cuántas personas y cuánto falta. Si una tanda es demasiado grande, se parte sola en dos y sigue. Podés trabajar en otra pestaña.'],
          ['calcular-confirmar-total', '«¿Qué sigue?»: el enlace para quien confirma', 'Al terminar aparece el total del convenio y un recuadro con el paso siguiente. «Copiar el enlace para quien confirma» le abre a la otra persona la pantalla con todo elegido, buscando sola.'],
          ['calcular-confirmar-confirmar-totales', 'Confirmá el mes entero con un botón', 'En Confirmar elegí «★ Todos los convenios» (si entrás sin convenio elegido, ya viene así). La pantalla busca sola lo calculado del mes y muestra personas, bruto, descuentos y neto. Tildá que revisaste y tocá «Confirmar N personas».'],
          ['calcular-confirmar-confirmado', 'Listo', 'Un cartel grande dice que quedó confirmado, y «¿Qué sigue?» ofrece «Cerrar el mes entero».'],
          ['calcular-confirmar-cerrar', 'Cerrá el mes entero', 'La pantalla busca sola lo confirmado de todos los convenios. Tildá que revisaste y tocá «Cerrar N personas». Recién con el mes cerrado salen recibos, reportes y banco.'],
          ['calcular-confirmar-celular', 'En el celular', 'La misma tarea, en una columna.'],
        ] },
      { id: 'anular', titulo: 'Corregir a una persona', video: null,
        pasos: [
          ['10-anular', 'Anulá y volvé a calcular', 'En Anular elegí el mes y el convenio. Para una sola persona, buscala en «Solo estos legajos». Apretá «Buscar lo calculado», tildá y anulá. Después calculá solo a esa persona.'],
        ] },
      { id: 'cerrar', titulo: 'El recibo oficial y cerrar un convenio suelto', video: null,
        pasos: [
          ['11-cerrar', 'Cerrar un solo convenio', 'Para cerrar un convenio suelto, en Cerrar elegí ese convenio en lugar de «Todos los convenios»: la pantalla busca sola lo confirmado y aparece «Cerrar N personas».'],
          ['firma-recibo-sin-firma', 'Sin firma, los recibos salen como copia', 'En Recibos, «Firma del recibo oficial» dice si hay una firma vigente.'],
          ['firma-recibo-vista', 'Proponé la firma', 'Nombre, cargo y la imagen escaneada de la firma. Antes de registrar ves cómo se va a imprimir.'],
          ['firma-recibo-pendiente', 'Queda pendiente', 'La aprueba otra persona. Recién ahí los recibos aprobados salen como «Recibo oficial».'],
        ] },
      { id: 'gaf', titulo: 'Paso 6: pase a GAF', video: null,
        pasos: [
          ['gaf-preparar', 'Prepará los archivos', 'Sólo aparece con una imputación aprobada. El diseño de los archivos viene elegido.'],
          ['gaf-archivos', 'Bajá los tres archivos', 'La pantalla dice que concilia con la imputación aprobada. Cada archivo se verifica antes de bajarlo.'],
          ['gaf-cotejo', 'Cotejo (opcional)', 'Elegí un archivo que ya tenías y la pantalla te dice si son idénticos o en qué difieren.'],
        ] },
      { id: 'corte', titulo: 'Fuentes propias: declarar el corte', video: null,
        pasos: [
          ['fuentes-corte-sin-corte', 'Sin corte', 'La pantalla dice qué falta cargar. Nunca muestra un cero inventado.'],
          ['fuentes-corte-declarar', 'Declará el corte', 'El primer mes que se liquida en MuniControl, como mm/aaaa, y una línea con el motivo.'],
          ['fuentes-corte-registrado', 'Corte registrado', 'Desde ahí, cada bloque de la pantalla dice de dónde sale.'],
        ] },
      { id: 'archivo', titulo: 'Archivo histórico de GRH: importar', video: null,
        pasos: [
          ['archivo-grh-importar-leido', 'Leé el respaldo', 'Elegí el archivo y tocá «Leer respaldo». Ves cuántos meses, legajos y recibos trae.'],
          ['archivo-grh-importar-subido', 'Subilo', '«Subir al archivo histórico». Al terminar, lo revisa y aprueba otra persona.'],
        ] },
      { id: 'recorrido', titulo: 'El recorrido guiado', video: null,
                pasos: [
          ['12-recorrido', 'Aprendé sin miedo a tocar algo', 'Cada paso resalta una parte de la pantalla y dice qué hacer.'],
        ] },
    ],
  },
  {
    id: 'personal', titulo: 'Personal y asistencia', para: 'Para quien lleva el padrón, revisa las horas de cada persona y decide los adicionales por dedicación.',
    capitulos: [
      { id: 'bajas-grh', titulo: 'Bajas y altas desde GRH en un clic', video: 'grh-bajas-preparar',
        pasos: [
          ['grh-bajas-preparar-archivo', 'Elegí el respaldo', 'En Personas › Bajas y altas desde GRH, elegí el archivo .sql.gz. Se lee en tu computadora: al servidor van sólo legajo, fecha y motivo.'],
          ['grh-bajas-preparar-comparacion', 'Revisá la comparación', 'Bajas, correcciones de alta y avisos, con fechas en día, mes y año. Todo viene tildado.'],
          ['grh-bajas-preparar-corte', 'Si se corta, repetí', 'El mismo envío se reconoce: no se duplica nada.'],
          ['grh-bajas-preparar-lote', 'Queda esperando aprobación', 'Quién lo preparó, cuándo y de qué respaldo.'],
          ['grh-bajas-preparar-celular', 'En el celular', 'La misma pantalla, en una columna.'],
        ] },
      { id: 'fuentes', titulo: 'Estructura, Ausentismo y Licencias con fuente propia', video: null,
        pasos: [
          ['fuentes-estructura-panel', 'Estructura', 'Legajos por mes, por convenio, por repartición y por sector, y la planta del año.'],
          ['fuentes-ausentismo-panel', 'Ausentismo', 'Licencias, excepciones horarias y preparte por mes. Antes del corte, el archivo de GRH no trae ausencias: lo dice en vez de mostrar cero.'],
          ['fuentes-licencias-panel', 'Licencias', 'Solicitudes, días y saldos aprobados desde el corte.'],
          ['fuentes-estructura-celular', 'En el celular', 'Las tablas se leen como tarjetas.'],
        ] },
      { id: 'dedicacion', titulo: 'Mayor dedicación y Full Time', video: null,
                pasos: [
          ['d01-mes', 'Elegí el mes que se va a liquidar', 'Apretá «Calcular propuesta». Se usan las marcas del mes anterior, como hasta ahora.'],
          ['d02-resumen', 'Mirá el resumen', 'Cuántas personas quedan en Full Time, cuántas con Mayor dedicación y cuántas cambian respecto del mes pasado.'],
          ['d03-fila', 'Leé cada fila', 'Horas por encima de 6 por día en el mes, lo que cobró el mes anterior y lo que propone el sistema. Cada 6 horas suman 5 %; con 40 horas o más, Full Time.'],
          ['d04-decision', 'Decidí', 'Aceptá la propuesta, dejala igual al mes anterior, elegí otro porcentaje, Full Time o «No corresponde».'],
          ['d05-sin-marcas', 'Personas sin marcas', 'Si el mes anterior cobraban algo, ya vienen marcadas «igual al mes anterior»: nadie pierde el adicional por un reloj caído.'],
          ['d06-buscar', 'Buscá a alguien', 'Por apellido o por legajo.'],
          ['d07-fijo', 'Dejá fijo lo que no cambia', 'Tildá «Fijo» en una persona, o «Dejar fijo lo elegido» para todas. El mes que viene se propone igual.'],
          ['d08-enviar', 'Enviá a Liquidación', 'Queda guardado lo que decidiste para cada persona. Liquidación lo carga como novedades y lo aprueba.'],
          ['d09-enviado', 'Si te equivocaste, retiralo', 'Mientras Liquidación no lo haya tomado, «Retirar envío para corregir» lo devuelve a tu pantalla.'],
        ] },
    ],
  },
  {
    id: 'aprobaciones', titulo: 'Aprobaciones', para: 'Para quien revisa y aprueba lo que prepara otra persona.',
    capitulos: [
      { id: 'para-aprobar', titulo: '«Para aprobar» y «Esperando a otra persona»', video: 'para-aprobar',
        pasos: [
          ['para-aprobar-dock', 'El número arriba a la izquierda', '«Para aprobar» con lo que te espera; debajo, «Esperando a otra persona».'],
          ['para-aprobar-inicio', 'El mismo aviso en Inicio', '«Tenés N cosas para aprobar», con un botón que abre la lista.'],
          ['para-aprobar-lista', 'La lista', 'Un convenio calculado para confirmar con su neto, un lote de novedades, una declaración familiar… Aparte, lo que espera a otra persona.'],
          ['para-aprobar-ver', 'Ver y aprobar', 'Muestra lo mínimo para decidir y aprobás ahí mismo, sin ir a la pantalla técnica.'],
          ['para-aprobar-todo', 'Aprobar todo lo que revisaste', 'Tildá «Lo revisé» en cada renglón y aprobá todo junto.'],
          ['para-aprobar-listo', 'Listo', 'Lo aprobado queda marcado y el número baja.'],
          ['para-aprobar-celular', 'En el celular', 'La lista ocupa toda la pantalla.'],
        ] },
      { id: 'bajas', titulo: 'Aprobar las bajas y altas desde GRH', video: null,
        pasos: [
          ['grh-bajas-aprobar-pendiente', 'Revisá el lote', 'Legajo, nombre, movimiento y estado.'],
          ['grh-bajas-aprobar-aprobado', 'Aprobá', '«Aprobar todo». Quedan aplicadas las bajas y correcciones, con quién aprobó y cuándo.'],
        ] },
      { id: 'archivo', titulo: 'Aprobar el archivo histórico de GRH', video: null,
        pasos: [
          ['archivo-grh-revisar-revisar', 'Revisá y aprobá', 'Mirá las cantidades, buscá algunos recibos, tildá que revisaste y tocá «Aprobar archivo histórico».'],
        ] },
      { id: 'bandeja', titulo: 'La bandeja «Aprobar todo lo del mes»', video: null,
                pasos: [
          ['a01-bandeja', 'Mirá qué te espera', 'Cada tarjeta es un tipo de pendiente con su cantidad. «Actualizar» vuelve a mirar todo.'],
          ['a02-tarjeta', 'Abrí y decidí', '«Revisar» abre la pantalla donde se ve el detalle completo y se aprueba o se rechaza.'],
        ] },
      { id: 'regla', titulo: 'Por qué aprueba otra persona', video: null,
        pasos: [] },
    ],
  },
  {
    id: 'funcionarios', titulo: 'Intendencia y Hacienda', para: 'Para quien necesita ver los números del municipio de un vistazo y simular un aumento, sin datos de ninguna persona.',
    capitulos: [
      { id: 'tablero', titulo: 'El Tablero del Intendente', video: 'tablero',
        pasos: [
          ['tablero-gasto', 'El gasto del último mes cerrado', 'Arriba, el número principal. El mes en curso, aparte.'],
          ['tablero-cifras', 'Personal, altas y bajas, ausentismo, relojes', 'Cada cifra con su variación.'],
          ['tablero-presupuesto', 'Presupuesto', 'La ordenanza y la planta presupuestada contra lo liquidado.'],
          ['tablero-celular', 'En el celular', 'Las mismas cifras, una debajo de la otra.'],
        ] },
      { id: 'alertas', titulo: 'Alertas que avisan solas', video: null,
        pasos: [
          ['alertas-lista', 'Leé las alertas', 'Qué circuitos se revisaron y qué hay que resolver, con «Resolver».'],
          ['alertas-umbrales', 'Ajustá los umbrales', 'Desde cuántos días un pendiente es viejo, cuántas horas sin marcas, etc.'],
        ] },
      { id: 'paritaria', titulo: 'Simulador de paritaria', video: 'paritaria',
        pasos: [
          ['paritaria-cargado', 'Cargá el mes cerrado', 'Dice qué leyó: liquidación, personas y escala del maestro.'],
          ['paritaria-alcance', 'Elegí el aumento y a quién alcanza', 'Porcentaje o monto, el valor, y los convenios y clases.'],
          ['paritaria-costo', 'Mirá el costo', 'Mensual, anual con aguinaldo, contribuciones y personas, comparado con el mes cerrado.'],
          ['paritaria-bono', 'Probá un bono y una garantía', 'Dice cuántas personas llegan a la garantía.'],
          ['paritaria-descargar', 'Bajalo en PDF o Excel', 'Para llevar a la reunión.'],
          ['paritaria-celular', 'En el celular', 'Las cifras principales, una debajo de la otra.'],
        ] },
      { id: 'analisis', titulo: 'Sueldos y asistencia, mes a mes', video: null,
                pasos: [
          ['f01-indicadores', 'El mes de un vistazo', 'Neto pagado, costo total con contribuciones, personas liquidadas y neto promedio, con la diferencia contra el mes anterior.'],
          ['f02-evolucion', 'Cómo viene el gasto', 'Una barra por mes con el neto de todo el municipio.'],
          ['f03-convenios', 'Dónde va la plata', 'Cada convenio con su monto y su parte del total, de mayor a menor.'],
          ['f04-relojes', 'Asistencia y relojes', 'Cada fila es un reloj y cada columna un mes: más oscuro, más marcas.'],
        ] },
    ],
  },
  {
    id: 'juridica', titulo: 'Jurídica y Legislativa', para: 'Para quien registra normas, lleva expedientes y contratos y sigue sus plazos.',
    capitulos: [
      { id: 'registro', titulo: 'Registro normativo', video: 'juridica-registro',
        pasos: [
          ['juridica-registro-menu', 'Entrá al Registro normativo', 'Jurídica y Legislativa en la barra de la izquierda. «Registrar norma» empieza una ficha nueva.'],
          ['juridica-registro-ficha', 'Completá la ficha', 'Número, año, título, temas, fecha y el PDF original.'],
          ['juridica-registro-pdf', 'Leé el texto del PDF', 'Elegí la página, contrastá el fragmento con el original y agregalo como artículo.'],
          ['juridica-registro-revisar', 'Revisá y guardá', 'Ves todo junto, con la huella del PDF. «Confirmar y guardar».'],
          ['juridica-registro-guardada', 'La ficha guardada', 'Con su versión, quién la registró y el PDF para descargar.'],
          ['juridica-registro-celular', 'En el celular', 'El registro se consulta igual.'],
        ] },
      { id: 'lector', titulo: 'Leer un documento', video: 'lector-documentos',
        pasos: [
          ['lector-documentos-texto', 'El texto y la página original', 'A la izquierda, el original; a la derecha, el texto.'],
          ['lector-documentos-extractos', 'Los extractos con su página', 'Fragmentos textuales; cada uno se abre en el original.'],
        ] },
      { id: 'expedientes', titulo: 'Expedientes', video: null,
        pasos: [
          ['juridica-expedientes-alta', 'Crealo', 'Número y carátula del expediente.'],
          ['juridica-expedientes-revisar', 'Revisá y confirmá', 'Todo lo que se va a guardar, antes de confirmar.'],
          ['juridica-expedientes-ficha', 'El expediente abierto', 'Ligado a su asunto, con su historial.'],
        ] },
      { id: 'contratos', titulo: 'Contratos', video: null,
        pasos: [
          ['juridica-contratos-ficha', 'La ficha', 'Número, título, contraparte, moneda e importe, vigencia.'],
          ['juridica-contratos-revisar', 'Revisá', 'El importe y las fechas, antes de confirmar.'],
          ['juridica-contratos-guardado', 'Guardado', 'Versión 1 del contrato.'],
        ] },
      { id: 'seguimientos', titulo: 'Seguimientos y alertas', video: null,
        pasos: [
          ['juridica-seguimientos-nuevo', 'Nuevo seguimiento', 'Qué hay que hacer y para cuándo.'],
          ['juridica-seguimientos-revisar', 'Revisá y confirmá', 'Todo lo que se guarda.'],
          ['juridica-seguimientos-tarjeta', 'La tarjeta', 'Con su estado y su fecha.'],
          ['juridica-alertas-centro', 'Alertas jurídicas', 'Por fecha: pasadas, hoy, próximos 7 días, más adelante, sin fecha y cerradas.'],
        ] },
    ],
  },
  {
    id: 'todos', titulo: 'Para todo el personal', para: 'Cómo entrar a MuniControl y lo que sirve en todas las pantallas.',
    capitulos: [
      { id: 'activar', titulo: 'La primera vez', video: null,
                pasos: [
          ['e02-activar', 'Activá tu cuenta', 'En la pantalla de ingreso, «Activar una invitación». Escribí el código a mano, elegí tu contraseña y listo.'],
        ] },
      { id: 'entrar', titulo: 'Entrar', video: null,
                pasos: [
          ['e01-entrar', 'Correo y contraseña', 'Lo que ves adentro depende de tu función: cada uno encuentra sus tareas y nada más.'],
        ] },
      { id: 'ayudas', titulo: 'Lo que ayuda en todas las pantallas', video: null,
        pasos: [
          ['buscar-legajo-buscar', 'Buscá por número de legajo', 'Escribí el legajo (o el apellido), marcá a la persona y «Usar este legajo».'],
          ['buscar-legajo-elegido', 'La pantalla queda con el legajo', 'No hace falta copiar datos de un Excel.'],
          ['buscar-legajo-celular', 'En el celular', 'El mismo buscador.'],
          ['fechas-campos', 'Fechas en formato argentino', 'Día, mes y año, y los meses con su nombre, aunque la computadora esté en inglés.'],
          ['fechas-error', 'Si la fecha no existe', 'Lo dice claro y no cambia el valor.'],
          ['motivos-propuesto', 'El motivo ya viene escrito', 'Dice qué se decide, qué versión y de qué mes. Podés elegir otro de la lista o agregar una nota, pero no hace falta escribir.'],
          ['pestana-oculta-aviso', 'Cambiar de pestaña no borra nada', 'Recién si la pestaña queda oculta más de 15 minutos se retiran los datos. «Volver a cargar» los trae de nuevo.'],
        ] },
      { id: 'archivo', titulo: 'Recibos viejos: el archivo histórico de GRH', video: null,
        pasos: [
          ['archivo-grh-consultar-buscar', 'Buscá', 'Por legajo, por mes o por los dos.'],
          ['archivo-grh-consultar-recibo', 'Abrí el recibo', 'Con todos sus conceptos y la fuente.'],
          ['archivo-grh-consultar-celular', 'En el celular', 'El recibo en una columna.'],
        ] },
      { id: 'asistente', titulo: 'Preguntarle al asistente', video: 'asistente',
        pasos: [
          ['asistente-pregunta', 'Escribí la pregunta', 'En Sistema y ayuda › Asistente.'],
          ['asistente-respuesta', 'Leé la respuesta y su fuente', 'Con los pasos para seguir y la fuente con su fecha de corte.'],
        ] },
    ],
  },
];
// La guía para todo el personal va primero en la portada.
GUIAS.unshift(GUIAS.pop());

// Bloque fijo de cada capítulo: [para qué sirve, qué hace, dónde impacta, qué sigue (y quién), si algo falla].
const BLOQUES = {
  'liquidacion/menu': ['ordenar el trabajo del mes para no saltear nada.', 'el menú de Liquidaciones muestra seis pasos en orden (1 Novedades, 2 Familia y datos, 3 Calcular, 4 Confirmar, 5 Cerrar y recibos, 6 Banco) y deja plegado lo que se usa poco en «Configuración avanzada». Tocar un paso sólo abre sus pantallas: no cambia ningún dato.', 'en ningún lado: es navegación. Cada uno ve sólo lo que su permiso le deja.', 'empezar por el paso 1 y seguir en orden. Cada pantalla dice quién prepara y quién aprueba.', 'si no encontrás una pantalla, escribí lo que querés hacer en el buscador del menú («banco», «aguinaldo», «931»).'],
  'liquidacion/preparar': ['dejar listo todo lo que el cálculo necesita antes de calcular: aguinaldo, docentes, diciembre, arraigo y garantía, y la convivencia con GRH.', 'cada tarjeta «Para quien prepara» arma una propuesta. Ninguna liquida ni paga: sólo deja algo pendiente de aprobación.', 'cuando otra persona la aprueba, cambia lo que usa el cálculo: el maestro salarial (importes), el programa de reglas (cómo se calcula cada concepto) o las novedades del mes (lo que entra al recibo de cada persona).', 'otra persona (no vos) entra en «Para aprobar» y aprueba. Después se calcula en el paso 3. Si la tarjeta te pide volver a tocar el botón después de la aprobación, hacelo.', 'si dice que hay una propuesta pendiente, esperá la aprobación y volvé a tocar el mismo botón: sigue desde donde quedó.'],
  'liquidacion/liquidar': ['calcular los sueldos del mes, darlos por buenos y cerrarlos, sin buscar botones.', 'al elegir el convenio la pantalla arma sola las tandas; «Calcular» las liquida con la barra de avance y al terminar muestra «¿Qué sigue?». En Confirmar y en Cerrar, «★ Todos los convenios» busca solo lo del mes entero: un tilde y un botón. El motivo viene escrito.', 'calcular arma el recibo de cada persona (todavía se puede anular). Confirmar lo deja firme. Cerrar habilita recibos, reportes, F.931 y banco. Nada de esto paga ni manda nada al banco.', 'lo que calculaste vos lo confirma otra persona: mandale el enlace de «¿Qué sigue?». Después se cierra el mes y se emiten los recibos.', 'si una tanda falla, dice por qué y se repite sola esa; si dice «no admiten cambios con tu cuenta», o lo calculaste vos o ya hay algo confirmado o cerrado de esas personas: mirá «Anular».'],
  'liquidacion/anular': ['corregir a una persona que salió mal sin rehacer todo el convenio.', '«Anular» deja sin efecto lo calculado o confirmado de esa persona; queda constancia de quién y por qué.', 'su recibo de ese mes vuelve a quedar sin liquidar hasta que lo calcules de nuevo.', 'corregís el dato (por ejemplo la novedad), la calculás de nuevo y se vuelve a confirmar (puede tener que hacerlo otra persona).', 'si «Anular» no aparece, la persona ya está cerrada: primero hay que reabrir el grupo.'],
  'liquidacion/cerrar': ['dejar el mes terminado y emitir recibos con validez.', '«Cerrar N personas» congela lo confirmado. La firma del recibo se propone una vez (nombre, cargo e imagen).', 'lo cerrado alimenta los recibos, el banco, el F.931 y los reportes. Con firma vigente, los recibos aprobados salen como «Recibo oficial» con la firma impresa; sin firma, salen como copia.', 'la firma la aprueba otra persona. Después se emiten los recibos y se pasa al paso 6, Banco.', 'si el servidor tarda al cerrar, la pantalla lo comprueba sola y termina en «Listo». Para cambiar algo cerrado, «Reabrir algo ya cerrado».'],
  'liquidacion/gaf': ['mandar a Contaduría la imputación del sueldo en el formato de GAF.', '«Preparar archivos para GAF» arma INSUARTE, INSUTACO e INSULEGA desde la imputación aprobada y verifica cada uno antes de bajarlo. El cotejo compara con un archivo que ya tenías.', 'en GAF (contabilidad y presupuesto), cuando Contaduría carga los archivos. MuniControl no cambia nada al bajarlos.', 'Contaduría carga los archivos en GAF. Si la imputación cambia, hay que volver a aprobarla y a bajarlos.', 'si no aparece el pase a GAF, la imputación todavía no está aprobada: buscala en «Para aprobar».'],
  'liquidacion/corte': ['decir desde qué mes manda MuniControl y hasta cuándo se lee el archivo de GRH.', '«Declarar corte» registra el primer mes propio, con el motivo y quién lo declaró.', 'en Estructura, Ausentismo, Licencias y el padrón: antes del corte muestran el archivo de GRH; desde el corte, MuniControl. No cambia ningún sueldo.', 'nada más: se declara una vez. Quien consulta ve el corte arriba de cada pantalla.', 'mientras no haya corte, cada pantalla dice «Sin corte declarado» y no inventa ceros.'],
  'liquidacion/archivo': ['tener los recibos viejos de GRH dentro de MuniControl, para consultarlos sin GRH.', '«Leer respaldo» lee el archivo en tu computadora y «Subir al archivo histórico» lo manda por partes, cada una con su huella.', 'sólo en el archivo histórico, de sólo lectura. No cambia liquidaciones propias ni el padrón.', 'otra persona revisa cantidades y algunos recibos y lo aprueba (guía de Aprobaciones). Recién ahí se puede consultar.', 'si se corta la subida, volvé a tocar «Subir al archivo histórico»: sigue con las partes que faltan.'],
  'liquidacion/recorrido': ['aprender la pantalla sin miedo a tocar algo.', '«¿Primera vez? Te guío paso a paso» oscurece la pantalla y explica cada parte; se maneja con Anterior y Siguiente o las flechas y se cierra con Escape.', 'en ningún lado: no cambia ningún dato.', 'cuando termines, hacé la tarea de verdad.', ''],
  'personal/bajas-grh': ['pasar a MuniControl, de una vez, las bajas y correcciones de alta que figuran en GRH.', 'elegís el respaldo de GRH, el sistema compara con el padrón propio y propone todo tildado; «Preparar todo» manda un solo lote con legajo, fecha y motivo.', 'cuando se aprueba, el padrón propio: quien queda de baja deja de liquidarse desde el día siguiente al último día.', 'otra persona aprueba el lote con «Aprobar todo» (quien prepara no ve ese botón).', 'si se corta el envío, la pantalla dice «No se confirmó el envío»: volvé a tocar «Preparar todo», no se duplica. Los avisos no se aplican solos.'],
  'personal/fuentes': ['consultar estructura, ausentismo y licencias sin depender de GRH en vivo.', 'cada pantalla muestra arriba el corte y separa en bloques lo que viene del archivo de GRH y lo que viene de MuniControl.', 'en ningún lado: sólo lectura.', 'nada. El corte lo declara una vez quien cierra las liquidaciones.', 'si un mes dice «Sin datos propios todavía», falta cargar algo (la pantalla dice qué). Las jornadas sin marcación no son ausencias hasta que Personal lo decida.'],
  'personal/dedicacion': ['decidir el adicional por mayor dedicación o Full Time de cada persona.', '«Calcular propuesta» usa las marcas del mes anterior; vos decidís por persona; «Enviar a Liquidación» guarda lo decidido.', 'cuando Liquidación lo carga y lo aprueba, el recibo del mes (adicional 44 en porcentaje y 95).', 'Liquidación lo ve arriba de todo en Novedades, lo carga y otra persona lo aprueba.', 'mientras Liquidación no lo tomó, «Retirar envío para corregir» lo devuelve.'],
  'aprobaciones/para-aprobar': ['que nada quede esperando sin que nadie lo sepa.', '«Para aprobar (N)» lista todo lo que espera tu decisión; «Ver y aprobar» aprueba ahí mismo y «Aprobar todo lo que revisé» aprueba lo tildado.', 'lo mismo que la pantalla de cada cosa: aprobar un lote de novedades lo pone en el próximo cálculo; confirmar un convenio lo deja listo para cerrar; aprobar maestro o reglas cambia cómo se calcula.', 'quien preparó lo ve en «Esperando a otra persona». Después sigue el paso siguiente del mes.', 'si aparece «La aprobación requiere otra persona», lo preparaste vos. Si el número no baja, tocá «Actualizar».'],
  'aprobaciones/bajas': ['controlar las bajas y correcciones que preparó Personal desde GRH.', '«Aprobar todo» aplica el lote completo con una sola decisión; «Rechazar todo» lo descarta.', 'el padrón propio: las bajas dejan de liquidarse.', 'nada más; si rechazaste, Personal arma otro lote.', ''],
  'aprobaciones/archivo': ['que el archivo histórico de GRH lo controle una segunda persona.', 'mirás cantidades y algunos recibos, opcionalmente comprobás la huella, tildás y aprobás.', 'el archivo queda vigente y consultable por todos los que tienen permiso.', 'ya se puede consultar desde Recibos viejos.', 'si querés estar segura de que es el mismo respaldo, elegilo en «Comprobar la huella con el archivo».'],
  'aprobaciones/bandeja': ['ver por mes todo lo pendiente de una segunda persona.', 'cada tarjeta es un tipo de pendiente; «Revisar» abre su pantalla.', 'lo que decidas en esa pantalla.', 'lo mismo que en «Para aprobar».', ''],
  'aprobaciones/regla': ['que cada cambio pase por dos manos.', 'quien prepara no puede aprobar lo suyo; el servidor lo controla siempre.', 'en todo lo que se aprueba.', 'si una cuenta prepara y no hay otra persona para aprobar, el sistema lo avisa.', ''],
  'funcionarios/tablero': ['ver los números del personal de un vistazo, sin datos de ninguna persona.', 'lee los meses cerrados y muestra totales: gasto, evolución de trece meses, convenios, altas y bajas, ausentismo, relojes y presupuesto.', 'en ningún lado: sólo lectura.', 'nada: se actualiza cuando Liquidación cierra un mes.', 'si una cifra dice que falta permiso, pedíselo a quien administra las cuentas.'],
  'funcionarios/alertas': ['enterarse a tiempo de lo que se está trabando.', 'revisa los circuitos y lista pendientes viejos, relojes sin marcas, novedades que vencen y datos faltantes; «Resolver» lleva a la pantalla; «Guardar umbrales» cambia cuándo avisa.', 'sólo los umbrales de aviso; no cambia sueldos ni datos.', 'quien tiene la tarea la resuelve en su pantalla y la alerta desaparece sola.', ''],
  'funcionarios/paritaria': ['saber cuánto cuesta un aumento antes de acordarlo.', '«Leer el mes cerrado» carga la base; elegís porcentaje o monto, bono o garantía, convenios y clases; bajás PDF o Excel.', 'en ningún lado: es una simulación, no cambia ningún sueldo ni el maestro.', 'si se acuerda, Liquidación carga la escala nueva en el maestro (propone) y otra persona la aprueba.', 'si dice que tu cuenta no puede leer los cierres, pedí el acceso de Liquidaciones.'],
  'funcionarios/analisis': ['seguir sueldos y asistencia mes a mes.', 'muestra totales por mes, por convenio y por reloj.', 'en ningún lado: sólo lectura, sin nombres ni sueldos de personas.', 'nada.', ''],
  'juridica/registro': ['tener cada norma del municipio con su PDF original, sus artículos y su historia.', '«Registrar norma» abre la ficha; «Leer texto del PDF» saca el texto de una página para que lo contrastes; «Revisar antes de guardar» y «Confirmar y guardar» crean la versión.', 'sólo el registro normativo; no cambia sueldos. Cada corrección es una versión nueva: nada se pisa.', 'quien consulta la encuentra por número, título, tema o texto; se le pueden agregar seguimientos.', 'si el PDF es escaneado y no tiene texto, usá el Lector documental. Si se corta al guardar, «Consultar este intento» confirma si se guardó, sin duplicar.'],
  'juridica/lector': ['leer un PDF o un escaneo y sacar fragmentos con su página.', 'si el PDF tiene texto lo usa tal cual; si es imagen, lo lee con OCR en tu computadora; «Preparar extractos con páginas» arma fragmentos textuales.', 'en ningún lado: el documento no se sube ni se guarda.', 'usás los extractos en la ficha de la norma o en el expediente.', 'el OCR puede confundir letras o números: tildá «Revisé este texto contra la imagen original» sólo después de compararlo.'],
  'juridica/expedientes': ['llevar los expedientes de cada asunto con su historial.', 'creás el expediente con número y carátula, lo revisás y lo confirmás; después se actualiza, se cierra o se reabre.', 'sólo el registro de expedientes.', 'quien consulta lo ve sin los botones para cambiarlo.', 'si se corta al confirmar, «Consultar este intento» dice si se guardó.'],
  'juridica/contratos': ['tener cada contrato con contraparte, importe y vigencia.', 'registrás la ficha, la revisás y la confirmás; editar la ficha y cambiar el estado son pasos separados.', 'sólo el registro de contratos; no paga nada.', 'quien consulta ve el contrato y sus versiones.', 'si cambió mientras lo editabas, la pantalla avisa y no pisa el cambio de otra persona.'],
  'juridica/seguimientos': ['que no se pase ningún plazo de una norma o expediente.', '«Nuevo seguimiento» registra qué hay que hacer y para cuándo; las alertas lo ordenan por fecha.', 'sólo los seguimientos; no cambia la norma.', 'quien tiene el seguimiento lo marca como resuelto y queda el historial.', 'una fecha pasada se marca «Fecha objetivo pasada»: no se borra sola.'],
  'todos/activar': ['elegir tu contraseña la primera vez.', '«Activar una invitación» con el código que te llega; quien maneja sueldos o permisos agrega un código del celular.', 'sólo tu cuenta.', 'entrás con tu correo y tu contraseña.', 'si te llega un enlace que ya trae el código, no lo abras y avisá.'],
  'todos/entrar': ['entrar a MuniControl.', 'correo del municipio y contraseña, desde cualquier computadora o celular.', 'en ningún lado.', 'ves las tareas de tu función.', 'si te olvidaste la contraseña, pedí una nueva invitación.'],
  'todos/ayudas': ['trabajar más rápido y sin errores en cualquier pantalla.', 'el buscador de personas acepta el número de legajo o el apellido; las fechas se escriben 30/11/2026; el motivo de cada decisión ya viene propuesto; cambiar de pestaña no borra nada.', 'en ningún lado por sí mismo: cada pantalla dice qué cambia su botón.', 'seguís con la tarea de la pantalla.', 'si dejaste la pestaña oculta más de 15 minutos, por seguridad se retiran los datos: tocá «Volver a cargar». Si una fecha no existe, el campo lo dice y no cambia nada.'],
  'todos/archivo': ['ver recibos viejos de GRH sin entrar a GRH.', 'buscás por legajo o por mes (mm/aaaa) y abrís el recibo.', 'en ningún lado: sólo lectura, marcado «Fuente: GRH (histórico)».', 'nada.', 'si dice «Escribí el mes como mm/aaaa», corregí el mes (por ejemplo 04/2008).'],
  'todos/asistente': ['responder preguntas sobre la gestión sin buscar pantalla por pantalla.', 'escribís la pregunta y responde con las fuentes internas, la fecha de corte y la pantalla donde seguir.', 'en ningún lado: no cambia datos y no muestra datos de personas a quien no tiene permiso.', 'si hace falta actuar, abrís la pantalla sugerida y hacés el paso ahí.', 'si no entiende, reformulá la pregunta. Revisá siempre la fuente y la fecha de corte.'],
};
const bloque = ([sirve, hace, impacta, sigue, falla]) => `Para qué sirve: ${sirve} · Qué hace: ${hace} · Dónde impacta: ${impacta} · Qué sigue: ${sigue}` + (falla ? ` · Si algo falla: ${falla}` : '');
for (const g of GUIAS) for (const c of g.capitulos) {
  const b = BLOQUES[g.id + '/' + c.id]; if (!b) throw new Error('Falta el bloque de ' + g.id + '/' + c.id);
  c.intro = bloque(b);
}

export const PROBLEMAS = [
  ['«El servidor todavía está guardando esta parte; esperá, se verifica solo»', 'No toques nada. Termina solo en «Listo».'],
  ['«Otra operación está en curso»', 'Esperá un minuto y repetí. Cerrá las pestañas de MuniControl que no uses.'],
  ['«La sesión venció»', 'Volvé a entrar. Lo que hiciste queda guardado.'],
  ['«La pestaña estuvo oculta más de 15 minutos: por seguridad se retiraron los datos»', 'Tocá «Volver a cargar». No se perdió nada de lo guardado.'],
  ['«No se confirmó el envío»', 'Se cortó la conexión. Volvé a tocar el mismo botón: el sistema reconoce el envío y no lo duplica.'],
  ['«Confirmación pendiente» con «Consultar este intento»', 'Tocalo: el sistema te dice si lo que mandaste se guardó.'],
  ['«Hay una propuesta pendiente»', 'Otra persona tiene que aprobarla o rechazarla en «Para aprobar». Después volvé a tocar el botón.'],
  ['«La aprobación requiere otra persona»', 'Lo preparaste vos: lo aprueba otra persona con permiso.'],
  ['«Sin datos propios todavía» o «Sin corte declarado»', 'Falta cargar algo o declarar el corte: la pantalla dice qué. No es un cero.'],
  ['Me olvidé la contraseña o perdí el celular del código', 'Pedile a quien administra MuniControl en el municipio una nueva invitación. Por seguridad nadie puede ver tu contraseña.'],
  ['«Tu cuenta no permite…» o «Tu cuenta no puede leer…»', 'Falta un permiso. Pedíselo al responsable de la plataforma.'],
  ['Un total que no esperabas', 'No confirmes. Anulá, revisá las novedades de esa persona y volvé a calcular.'],
];
