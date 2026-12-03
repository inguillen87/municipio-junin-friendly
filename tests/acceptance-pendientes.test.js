// Aceptación municipal: requisitos de la oficina que dependen de un trabajo todavía no integrado o de un dato que la
// oficina no entregó. Quedan como «todo» con su ID para que el informe de pruebas los muestre en cada publicación sin
// fallar. Cuando el trabajo se integre, la prueba indicada en docs/REQUISITOS_OFICINA_LIQUIDACIONES.md reemplaza a
// la pendiente (y la prueba de cobertura exige actualizar el catálogo).
import test from 'node:test';


test('REQ-017 archivo de pago Santander', { todo: 'falta el diseño del archivo: la oficina no entregó una muestra ni la especificación del banco' });
test('REQ-019 rótulo de la firma de las planillas: «Liquidación» (MOD-8) o «Contaduría» (producto)', { todo: 'decisión de la oficina sobre el nombre del área que firma; la estructura de una y dos firmas ya está cubierta' });
test('REQ-021 reimportar el mismo archivo de novedades de GRH para el mismo mes no duplica renglones guardados', { todo: 'depende de la importación de novedades de GRH en curso: falta la prueba de extremo a extremo contra la base del laboratorio' });
test('REQ-022 importar la declaración familiar de GRH: legajo sin declaración queda «sin declarar», nunca «sin cargas»', { todo: 'depende de la importación de familia de GRH en curso; el motor ya distingue ambos casos' });
