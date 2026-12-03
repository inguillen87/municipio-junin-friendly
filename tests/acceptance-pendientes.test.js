// Aceptación municipal: requisitos de la oficina que dependen de un trabajo todavía no integrado o de un dato que la
// oficina no entregó. Quedan como «todo» con su ID para que el informe de pruebas los muestre en cada publicación sin
// fallar. Cuando el trabajo se integre, la prueba indicada en docs/REQUISITOS_OFICINA_LIQUIDACIONES.md reemplaza a
// la pendiente (y la prueba de cobertura exige actualizar el catálogo).
import test from 'node:test';

const DICIEMBRE = 'depende de la rama claude/diciembre-reglas (assets/diciembre-2026-compose.js y sus pruebas), todavía no integrada';

test('REQ-002 bono 550 sólo a quien cumple la regla: clases 3-A a 13-I de la J42, en la segunda liquidación', { todo: DICIEMBRE });
test('REQ-004 garantía 196: compara bruto + bono contra el mínimo del acta y resta el bono sólo a quien lo cobra, sin doble descuento', { todo: DICIEMBRE });
test('REQ-006 contribución patronal 703 del convenio 1: 10,753 % hasta abril de 2027 y corte de vigencia explícito', { todo: DICIEMBRE });
test('REQ-023 aguinaldo: mejor mes del semestre de (993 + 169 + 195) menos retroactivos, sumando las liquidaciones del mes salvo la V', { todo: DICIEMBRE });
test('REQ-024 antigüedad recalculada al 31/12 con la fracción de seis meses, para enero', { todo: DICIEMBRE });
test('REQ-025 escala de diciembre: 3-A según el Acta 007/2026 y las demás clases por coeficiente del Acta Provincial 20', { todo: DICIEMBRE });
test('REQ-017 archivo de pago Santander', { todo: 'falta el diseño del archivo: la oficina no entregó una muestra ni la especificación del banco' });
test('REQ-019 rótulo de la firma de las planillas: «Liquidación» (MOD-8) o «Contaduría» (producto)', { todo: 'decisión de la oficina sobre el nombre del área que firma; la estructura de una y dos firmas ya está cubierta' });
test('REQ-021 reimportar el mismo archivo de novedades de GRH para el mismo mes no duplica renglones guardados', { todo: 'depende de la importación de novedades de GRH en curso: falta la prueba de extremo a extremo contra la base del laboratorio' });
test('REQ-022 importar la declaración familiar de GRH: legajo sin declaración queda «sin declarar», nunca «sin cargas»', { todo: 'depende de la importación de familia de GRH en curso; el motor ya distingue ambos casos' });
