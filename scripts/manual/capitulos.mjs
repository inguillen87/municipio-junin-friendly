// Contenido del manual de MuniControl. Cada guía es para una función (no para una persona en particular) y reúne
// capítulos; cada paso nombra su captura (de scripts/capture-manual-*.mjs) y lo que hay que hacer, en una o dos frases.
export const GUIAS = [
  {
    id: 'liquidacion', titulo: 'Liquidación de haberes', para: 'Para quien calcula, confirma, anula y cierra los sueldos del mes.',
    capitulos: [
      { id: 'liquidar', titulo: 'Liquidar un convenio', intro: 'Todo se hace desde Liquidaciones, Calcular, en la tarjeta «Liquidar un convenio». Tiene cuatro tareas en el orden del trabajo y cada una muestra solo sus pasos.', pasos: [
        ['01-tareas', 'Elegí la tarea', 'Calcular, Confirmar, Anular o Cerrar. Si es la primera vez, el botón de arriba a la derecha te muestra cada parte de la pantalla.'],
        ['02-mes-convenio', 'Elegí el mes, el tipo y el convenio', 'El número al lado de cada convenio es la cantidad de personas que tiene.'],
        ['03-buscar-persona', 'Dejá afuera a quien no cobra este mes', 'Escribí el apellido o el legajo y tocá la persona en la lista. No hace falta saber el legajo de memoria.'],
        ['04-elegidas', 'Revisá a quiénes elegiste', 'Quedan como etiquetas con su nombre y se sacan con la cruz. La próxima vez el sistema te ofrece la misma lista.'],
        ['05-calcular', 'Calculá', 'El convenio se reparte en tandas y se calcula una por una. Si una tanda falla, dice por qué y se puede repetir.'],
        ['06-total', 'Mirá el total antes de confirmar', 'Personas, bruto, descuentos y neto del convenio, al centavo.'],
        ['07-confirmar-motivo', 'El motivo ya está escrito', 'Tildá que revisaste. Si querés, cambiá el motivo.'],
        ['08-confirmar', 'Confirmá', 'Queda registrado quién confirmó y cuándo. Se puede anular después.'],
        ['09-confirmado', 'Listo', 'El aviso verde dice cuántas personas quedaron confirmadas.'],
      ] },
      { id: 'anular', titulo: 'Corregir a una persona', intro: 'Cuando alguien salió mal, se anula solo a esa persona, se corrige el dato y se vuelve a calcular. No se borra nada: queda constancia de quién anuló y por qué.', pasos: [
        ['10-anular', 'Anulá y volvé a calcular', 'En Anular elegí el mes y el convenio. Para una sola persona, buscala en «Solo estos legajos». Apretá «Buscar lo calculado», tildá y anulá. Después calculá solo a esa persona.'],
      ] },
      { id: 'cerrar', titulo: 'Cerrar el mes', intro: 'Cerrar deja lo confirmado listo para recibos, banco y reportes. Para cambiar algo cerrado primero hay que reabrirlo.', pasos: [
        ['11-cerrar', 'Cerrá lo confirmado', 'En Cerrar elegí el mes y el convenio y apretá «Buscar lo calculado». Aparece «Cerrar N personas». Si el servidor tarda, la pantalla lo comprueba sola y termina en «Listo». Para cambiar algo ya cerrado, «Reabrir algo ya cerrado» te lleva a la reapertura con el mes elegido: se reabre el grupo completo y su copia queda guardada.'],
      ] },
      { id: 'dedicacion-recibida', titulo: 'La Mayor dedicación que manda Personal', intro: 'Cuando Personal envía la Mayor dedicación del mes, aparece arriba de todo en Novedades. No hay que cargar nada a mano.', pasos: [
        ['n01-bandeja', 'Cargala o devolvela', '«Cargar N novedades» arma el lote con el 44 (el porcentaje va en unidades) y el 95, y lo manda a la aprobación de siempre. Si algo no cierra, «Devolver a Personal» con un comentario corto.'],
      ] },
      { id: 'recorrido', titulo: 'El recorrido guiado', intro: 'El botón «¿Primera vez? Te guío paso a paso» oscurece la pantalla y explica cada parte. No cambia ningún dato. Se maneja con Anterior y Siguiente o con las flechas, y se cierra con Escape.', pasos: [
        ['12-recorrido', 'Aprendé sin miedo a tocar algo', 'Cada paso resalta una parte de la pantalla y dice qué hacer.'],
      ] },
    ],
  },
  {
    id: 'personal', titulo: 'Personal y asistencia', para: 'Para quien revisa las horas de cada persona y decide los adicionales por dedicación.',
    capitulos: [
      { id: 'dedicacion', titulo: 'Mayor dedicación y Full Time', intro: 'Está en Relojes y marcaciones. El sistema propone el adicional de cada persona con las marcas del mes anterior y muestra lo que cobró en el último recibo. Vos decidís, Liquidación lo carga y lo aprueba. Nada se paga solo.', pasos: [
        ['d01-mes', 'Elegí el mes que se va a liquidar', 'Apretá «Calcular propuesta». Se usan las marcas del mes anterior, como hasta ahora.'],
        ['d02-resumen', 'Mirá el resumen', 'Cuántas personas quedan en Full Time, cuántas con Mayor dedicación y cuántas cambian respecto del mes pasado.'],
        ['d03-fila', 'Leé cada fila', 'Horas por encima de 6 por día en el mes, lo que cobró el mes anterior y lo que propone el sistema. Cada 6 horas suman 5 %; con 40 horas o más, Full Time.'],
        ['d04-decision', 'Decidí', 'Aceptá la propuesta, dejala igual al mes anterior, elegí otro porcentaje, Full Time o «No corresponde».'],
        ['d05-sin-marcas', 'Personas sin marcas', 'Son quienes no ficharon en los relojes conectados, por ejemplo porque el reloj está sin red. Si el mes anterior cobraban algo, ya vienen marcadas «igual al mes anterior»: nadie pierde el adicional por un reloj caído.'],
        ['d06-buscar', 'Buscá a alguien', 'Por apellido o por legajo.'],
        ['d07-fijo', 'Dejá fijo lo que no cambia', 'Tildá «Fijo» en una persona, o «Dejar fijo lo elegido» para todas. El mes que viene se propone igual, sin volver a decidirlo. Se destilda cuando haga falta.'],
        ['d08-enviar', 'Enviá a Liquidación', 'Queda guardado lo que decidiste para cada persona. Liquidación lo carga como novedades y lo aprueba.'],
        ['d09-enviado', 'Si te equivocaste, retiralo', 'Mientras Liquidación no lo haya tomado, «Retirar envío para corregir» lo devuelve a tu pantalla. Si Liquidación te lo devuelve, ves su comentario arriba.'],
      ] },
    ],
  },
];
GUIAS.push({
  id: 'aprobaciones', titulo: 'Aprobaciones', para: 'Para quien revisa y aprueba lo que prepara otra persona.',
  capitulos: [
    { id: 'bandeja', titulo: 'La bandeja de pendientes', intro: 'Está en «Aprobar todo». Junta en un solo lugar todo lo que espera la revisión de una segunda persona. La bandeja no aprueba nada sola: cada tarjeta lleva a su pantalla.', pasos: [
      ['a01-bandeja', 'Mirá qué te espera', 'Cada tarjeta es un tipo de pendiente con su cantidad. Arriba dice cuántos te esperan a vos. «Actualizar» vuelve a mirar todo.'],
      ['a02-tarjeta', 'Abrí y decidí', 'La tarjeta muestra lo más reciente. «Revisar» abre la pantalla donde se ve el detalle completo y se aprueba o se rechaza con un motivo.'],
    ] },
    { id: 'regla', titulo: 'Por qué aprueba otra persona', intro: 'Quien prepara algo no puede aprobarlo: así cada cambio pasa por dos manos. Si una cuenta prepara y no hay otra persona para aprobar, el sistema lo avisa en la tarjeta.', pasos: [] },
  ],
});
GUIAS.push({
  id: 'funcionarios', titulo: 'Intendencia y funcionarios', para: 'Para quien necesita ver los números del municipio de un vistazo, sin datos de ninguna persona.',
  capitulos: [
    { id: 'analisis', titulo: 'Sueldos y asistencia, mes a mes', intro: 'Aparece en la pantalla de inicio para quien tiene permiso de consulta. Muestra solo totales: ninguna pantalla de este capítulo deja ver el sueldo o el nombre de una persona. Los meses cerrados en MuniControl reemplazan a los de GRH.', pasos: [
      ['f01-indicadores', 'El mes de un vistazo', 'Neto pagado, costo total con contribuciones, personas liquidadas y neto promedio, con la diferencia contra el mes anterior.'],
      ['f02-evolucion', 'Cómo viene el gasto', 'Una barra por mes con el neto de todo el municipio. La más oscura es el último mes completo; la punteada, el mes que todavía se está cerrando. Al pasar el mouse se ve cada convenio.'],
      ['f03-convenios', 'Dónde va la plata', 'Cada convenio con su monto y su parte del total, de mayor a menor. Al lado, el aguinaldo, las vacaciones y las otras liquidaciones del último año.'],
      ['f04-relojes', 'Asistencia y relojes', 'Cada fila es un reloj y cada columna un mes: más oscuro, más marcas; un hueco, un mes sin envíos. Abajo, qué relojes están al día hoy.'],
    ] },
  ],
});
GUIAS.unshift({
  id: 'todos', titulo: 'Para todo el personal', para: 'Cómo entrar a MuniControl y activar la cuenta la primera vez.',
  capitulos: [
    { id: 'activar', titulo: 'La primera vez', intro: 'Te llega un código de invitación por un canal del municipio. Se usa una sola vez para elegir tu contraseña. Si te llega un enlace que ya trae el código, no lo abras y avisá.', pasos: [
      ['e02-activar', 'Activá tu cuenta', 'En la pantalla de ingreso, «Activar una invitación». Escribí el código a mano, elegí tu contraseña y listo. Quien maneja sueldos o permisos agrega un código del celular.'],
    ] },
    { id: 'entrar', titulo: 'Entrar', intro: 'Se entra con el correo del municipio y tu contraseña, desde cualquier computadora o celular.', pasos: [
      ['e01-entrar', 'Correo y contraseña', 'Lo que ves adentro depende de tu función: cada uno encuentra sus tareas y nada más.'],
    ] },
  ],
});
export const PROBLEMAS = [
  ['«El servidor todavía está guardando esta parte; esperá, se verifica solo»', 'No toques nada. Termina solo en «Listo».'],
  ['«Otra operación está en curso»', 'Esperá un minuto y repetí. Cerrá las pestañas de MuniControl que no uses.'],
  ['«La sesión venció»', 'Volvé a entrar. Lo que hiciste queda guardado.'],
  ['Me olvidé la contraseña o perdí el celular del código', 'Pedile a quien administra MuniControl en el municipio una nueva invitación. Por seguridad nadie puede ver tu contraseña.'],
  ['«Tu cuenta no permite…»', 'Falta un permiso. Pedíselo al responsable de la plataforma.'],
  ['Un total que no esperabas', 'No confirmes. Anulá, revisá las novedades de esa persona y volvé a calcular.'],
];
