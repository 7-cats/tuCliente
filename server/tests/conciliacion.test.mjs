import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBase } from '../db.mjs';
import { asignarCobro, instalarConciliacion, verificarIngreso } from '../conciliacion.mjs';

const periodo = '2026-11';
const desde = new Date('2026-12-01T12:00:00Z');
const ahora = new Date('2026-12-02T12:00:00Z');
const cuitReceptor = '30000000003';
const bruma = { periodo, localId: 'bruma', cvu: '0000000000000000000001', cuitReceptor, desde };
const sol = { ...bruma, localId: 'sol', cvu: '0000000000000000000002' };
const libre = '0000000000000000000003';
const ingreso = {
  estado: 'acreditada', direccion: 'entrada', moneda: 'ARS', centavos: 250000,
  cvu: bruma.cvu, cuitReceptor, cuitOrigen: '30000000001', fecha: '2026-12-01T12:01:00Z',
};

test('el prototipo rechaza bases persistentes antes de consultar al proveedor', async () => {
  const persistente = { enMemoria: false };
  const proveedor = { consultar: () => assert.fail('No se debe consultar al proveedor') };
  await assert.rejects(instalarConciliacion(persistente), /memoria/);
  await assert.rejects(asignarCobro(persistente, bruma), /memoria/);
  await assert.rejects(verificarIngreso(persistente, proveedor, 'OPBRUMA01', ahora), /memoria/);
});

test('conciliación de ingresos con dos comercios que deben el mismo importe', async t => {
  const db = await abrirBase({ memoria: true });
  t.after(() => db.close());
  await instalarConciliacion(db);
  await db.query(`INSERT INTO piloto.cuentas(id,nombre,clave_hash,admin) VALUES ('admin','Seven Cats','prueba',true)`);
  await db.query(`INSERT INTO piloto.locales(id,nombre,punto,cuit) VALUES
    ('bruma','Café Bruma',1,'30000000001'), ('sol','Tienda Sol',1,'30000000002'),
    ('ombu','Librería Ombú',1,'30000000004'), ('sin-cuit','Sin CUIT',1,NULL)`);
  await db.query(`INSERT INTO piloto.cierres(periodo,emitido,admin_id) VALUES
    ('2026-10','2026-11-01T10:00:00Z','admin'), ('2026-11','2026-12-01T10:00:00Z','admin')`);
  await db.query(`INSERT INTO piloto.extractos(periodo,local_id,extracto) VALUES
    ('2026-10','bruma','{"neto":250000}'),
    ('2026-11','bruma','{"neto":250000}'), ('2026-11','sol','{"neto":250000}'),
    ('2026-11','ombu','{"neto":-150000}'), ('2026-11','sin-cuit','{"neto":250000}')`);

  const saldados = async () => (await db.query(`SELECT periodo,local_id,neto::int
    FROM piloto.transferencias ORDER BY periodo,local_id`)).rows;
  function verificar(id, cambios = {}) {
    const proveedor = { consultar: async buscado => {
      assert.equal(buscado, id);
      return cambios === null ? null : { id, ...ingreso, ...cambios };
    } };
    return verificarIngreso(db, proveedor, id, ahora);
  }

  await asignarCobro(db, bruma);
  await t.test('asigna un único CVU por deuda y solo para locales deudores identificados con cierre emitido', async () => {
    assert.deepEqual(await asignarCobro(db, bruma), { periodo, localId: 'bruma', centavos: 250000 });
    for (const invalido of [
      { ...bruma, cvu: libre }, { ...bruma, periodo: '2026-10' },
      { ...sol, desde: new Date('2026-12-01T09:59:59Z') }, { ...bruma, cuitReceptor: '30000000006' },
      { ...sol, cvu: bruma.cvu }, { ...sol, cvu: libre, localId: 'ombu' },
      { ...sol, cvu: libre, localId: 'sin-cuit' }, { ...sol, cvu: libre, periodo: '2026-12' },
    ]) await assert.rejects(asignarCobro(db, invalido));
  });
  await asignarCobro(db, sol);

  await t.test('la consulta sin resultado o en curso deja el comercio pendiente', async () => {
    assert.equal((await verificar('OPBRUMA01', null)).estado, 'pendiente');
    assert.equal((await verificar('OPBRUMA01', { estado: 'pendiente' })).estado, 'pendiente');
    assert.deepEqual(await saldados(), []);
  });

  await t.test('un error transitorio llega al trabajador y permite reintentar la misma operación', async () => {
    const interrumpido = { consultar: async () => { throw new Error('Proveedor sin conexión'); } };
    await assert.rejects(verificarIngreso(db, interrumpido, 'OPBRUMA01', ahora), /sin conexión/);
    assert.deepEqual(await saldados(), []);
    assert.deepEqual((await db.query('SELECT operacion FROM piloto.ingresos_ensayo')).rows, []);
  });

  await t.test('los desvíos se revisan sin cancelar ninguna deuda', async () => {
    const casos = [
      { id: 'IDERRONEO' }, { estado: 'revertida' }, { direccion: 'salida' }, { moneda: 'USD' },
      { centavos: 249999 }, { centavos: 250001 }, { centavos: 250000.1 }, { centavos: '250000' },
      { cvu: libre }, { cvu: sol.cvu }, { cuitOrigen: '30000000002' }, { cuitOrigen: null },
      { cuitReceptor: '30000000005' }, { fecha: '2026-12-01T11:59:59Z' },
      { fecha: '2026-12-03T00:00:00Z' }, { fecha: 'fecha inválida' },
    ];
    for (const [i, cambios] of casos.entries()) {
      const resultado = await verificar('OPREVISION' + i, cambios);
      assert.equal(resultado.estado, 'revision', JSON.stringify(cambios));
      assert.ok(resultado.motivo);
    }
    assert.deepEqual(await saldados(), []);
  });

  await t.test('un mismo ingreso pendiente que se confirma por duplicado solo cancela noviembre de Bruma', async () => {
    const respuestas = await Promise.all([verificar('OPBRUMA01'), verificar('OPBRUMA01')]);
    assert.deepEqual(respuestas.map(r => r.estado).sort(), ['aplicada', 'duplicada']);
    assert.equal((await verificar('OPBRUMA01')).estado, 'duplicada');
    assert.deepEqual(await saldados(), [{ periodo, local_id: 'bruma', neto: 250000 }]);
  });

  await t.test('la reversión posterior genera una alerta persistente y conserva el asiento original', async () => {
    const aviso = await verificar('OPBRUMA01', { estado: 'revertida' });
    assert.equal(aviso.estado, 'revision');
    assert.equal(aviso.localId, 'bruma');
    assert.equal(aviso.periodo, periodo);
    assert.equal((await verificar('OPBRUMA01')).estado, 'revision');
    const { rows } = await db.query(`SELECT i.estado, i.alerta, t.admin_id FROM piloto.ingresos_ensayo i
      JOIN piloto.transferencias t ON t.verificacion=i.operacion WHERE i.operacion='OPBRUMA01'`);
    assert.deepEqual(rows, [{ estado: 'aplicada', alerta: aviso.motivo, admin_id: null }]);
    assert.deepEqual(await saldados(), [{ periodo, local_id: 'bruma', neto: 250000 }]);
  });

  await t.test('dos operaciones distintas a la vez para Tienda Sol dejan una en revisión', async () => {
    const origen = { cvu: sol.cvu, cuitOrigen: '30000000002' };
    const respuestas = await Promise.all([verificar('OPSOL0001', origen), verificar('OPSOL0002', origen)]);
    assert.deepEqual(respuestas.map(r => r.estado).sort(), ['aplicada', 'revision']);
    assert.deepEqual(await saldados(), [
      { periodo, local_id: 'bruma', neto: 250000 },
      { periodo, local_id: 'sol', neto: 250000 },
    ]);
  });
});
