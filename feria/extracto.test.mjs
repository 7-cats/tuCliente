import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarTransferencia, centavos } from './extracto.mjs';

const orden = { ref: 'TC-202702-01', issuedDate: '2027-02-02' };
const cabecera = 'referencia;operacion;importe;fecha';
const fila = 'TC-202702-01;TR-99;4000,01;2027-02-03';
const buscar = (csv) => buscarTransferencia(csv, orden, '2027-02-04');

test('encuentra solo la cuota exacta, tolera BOM, comillas y decimales con coma o punto', () => {
  const csv = '\uFEFF' + cabecera + '\r\nTC-202702-010;TR-97;100;2027-02-03\r\n' + fila;
  for (const texto of [csv, csv.replace('4000,01', '"4000.01"')]) {
    assert.deepEqual(buscar(texto), { id: 'TR-99', amount: 400001, date: '2027-02-03' });
  }
  assert.equal(centavos('0,01'), 1);
  assert.equal(centavos('4030.9'), 403090);
});

test('impide aplicar una referencia ausente, ambigua o con operación repetida', () => {
  const csv = cabecera + '\n' + fila;
  assert.throws(() => buscar(csv.replace('-01;', '-02;')), /no contiene/);
  assert.throws(() => buscar(csv + '\n' + fila.replace('TR-99', 'TR-97')), /varias filas/);
  assert.throws(() => buscar(csv + '\n' + fila.replace('-01;', '-02;').toLowerCase()), /más de una/);
});

test('rechaza encabezados, montos, identificadores y fechas incorrectos', () => {
  const csv = cabecera + '\n' + fila;
  assert.throws(() => buscar(csv.replace('importe', 'dolares')), /encabezados/);
  assert.throws(() => buscar(csv.replace('TR-99', '=SUM(1)')), /operación/);
  for (const monto of ['1.000', '1,000.20', '-1', '0', '1e3', '999999999999999']) {
    assert.throws(() => buscar(csv.replace('4000,01', monto)), /importe/);
  }
  for (const dia of ['03/02/2027', '2027-02-29', '2027-02-01', '2027-02-05']) {
    assert.throws(() => buscar(csv.replace('2027-02-03', dia)), /fecha/);
  }
});
