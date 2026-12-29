import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accesos, instalar } from '../../feria/backend.mjs';
import { identificar, iniciar } from '../../feria/invitados.mjs';
import { ingresarCorreo, ingresarGoogle, instalarCuentas, registrarCorreo } from '../../feria/cuentas.mjs';
import { digest, nuevaClave } from '../accesos.mjs';
import { abrirBase } from '../db.mjs';

test('Feria · métodos de acceso de visitantes', async (t) => {
  const db = await abrirBase({ memoria: true });
  t.after(() => db.close());
  const usuarios = accesos();
  await instalar(db, usuarios);
  await db.transaction(instalarCuentas);
  const ahora = new Date('2026-12-28T15:00:00Z');
  const datos = { email: 'luna@example.test', password: '  p@seø de feria  ' };
  const google = { email: datos.email, sub: 'google-luna' };
  const uno = async (sql, args) => (await db.query(sql, args)).rows[0];
  const sesion = (r) => uno('SELECT cuenta_id,vence FROM piloto.sesiones WHERE hash=$1', [digest(r.sesion)]);
  const cuenta = (id) =>
    uno(
      'SELECT a.nombre,a.dni,a.clave_hash,f.* FROM piloto.cuentas a JOIN piloto.feria_cuentas f ON f.cuenta_id=a.id WHERE a.id=$1',
      [id],
    );
  async function visita() {
    const cookie = await iniciar(db, ahora);
    return { cookie, actor: await identificar(db, cookie, ahora) };
  }
  const turno = (id) =>
    db.query(
      "INSERT INTO piloto.feria_turnos(ed,cliente_id,local_id,estado,want,creado,vence) VALUES(1,$1,'p01','wait',false,$2,$3)",
      [id, ahora, new Date(+ahora + 60000)],
    );

  const { actor, cookie } = await visita();
  await t.test(
    'al guardar con correo se conserva el titular y su turno, sin enviar el mail al puesto',
    async () => {
      await turno(actor.id);
      const alta = await registrarCorreo(db, actor, { ...datos, email: '  Luna@EXAMPLE.test ' }, ahora);
      assert.equal(alta.convertida, true);
      const actual = await cuenta(actor.id);
      assert.equal(actual.dni, null);
      assert.equal(actual.nombre, 'Visitante');
      assert.equal(actual.email, datos.email);
      assert.ok(actual.password_hash.startsWith('scrypt-'));
      assert.ok(!actual.password_hash.includes(datos.password));
      assert.notEqual(actual.clave_hash, digest(datos.password));
      assert.equal(actual.google_sub, null);
      assert.equal(await identificar(db, cookie, ahora), null);
      assert.equal((await sesion(alta)).cuenta_id, actor.id);
      assert.equal(+new Date((await sesion(alta)).vence), +ahora + 86400000);
      assert.ok(
        await uno("SELECT 1 FROM piloto.feria_turnos WHERE cliente_id=$1 AND estado='wait'", [actor.id]),
      );
      await assert.rejects(registrarCorreo(db, actor, { ...datos, email: 'otro@example.test' }, ahora), {
        status: 401,
      });
    },
  );

  await t.test(
    'el correo se normaliza, la contraseña conserva espacios y cada alta tiene su propia sal',
    async () => {
      const otra = await registrarCorreo(db, null, { ...datos, email: 'sol@example.test' }, ahora);
      assert.equal(otra.convertida, false);
      const id = (await sesion(otra)).cuenta_id;
      assert.notEqual((await cuenta(id)).password_hash, (await cuenta(actor.id)).password_hash);
      const acceso = await ingresarCorreo(db, null, { ...datos, email: datos.email.toUpperCase() }, ahora);
      assert.equal((await sesion(acceso)).cuenta_id, actor.id);
      await assert.rejects(ingresarCorreo(db, null, { ...datos, password: datos.password.trim() }, ahora), {
        status: 401,
      });
      for (const email of ['', 'x@@example.test', 'ana @example.test', 'a@example..test', 'a@.test', 'a@b']) {
        await assert.rejects(registrarCorreo(db, null, { ...datos, email }, ahora), { status: 400 });
      }
      for (const password of [null, 'corta', ' '.repeat(10), 'x'.repeat(129)]) {
        await assert.rejects(registrarCorreo(db, null, { ...datos, password }, ahora), { status: 400 });
      }
      await db.query('UPDATE piloto.cuentas SET habilitada=false WHERE id=$1', [id]);
      await assert.rejects(ingresarCorreo(db, null, { ...datos, email: 'sol@example.test' }, ahora), {
        status: 401,
      });
    },
  );

  await t.test('Google solo se vincula desde la cuenta correcta y con el mismo correo', async () => {
    const titular = { id: actor.id };
    const otra = await visita();
    await assert.rejects(ingresarGoogle(db, otra.actor, google, ahora, 'entrar'), { status: 409 });
    await assert.rejects(ingresarGoogle(db, otra.actor, google, ahora, 'vincular'), { status: 403 });
    await assert.rejects(ingresarGoogle(db, null, google, ahora, 'vincular'), { status: 403 });
    await assert.rejects(
      ingresarGoogle(db, titular, { ...google, email: 'otro@example.test' }, ahora, 'vincular'),
      { status: 409 },
    );
    assert.equal((await cuenta(actor.id)).google_sub, null);
    assert.equal((await identificar(db, otra.cookie, ahora)).id, otra.actor.id);
    const vinculada = await ingresarGoogle(db, titular, google, ahora, 'vincular');
    assert.deepEqual(vinculada, { vinculada: true });
    assert.equal((await cuenta(actor.id)).google_sub, google.sub);
    await assert.rejects(ingresarGoogle(db, titular, { ...google, sub: 'otro' }, ahora, 'vincular'), {
      status: 409,
    });
    await assert.rejects(ingresarGoogle(db, null, { ...google, sub: 'otro' }, ahora, 'entrar'), {
      status: 409,
    });
    const retorno = await ingresarGoogle(
      db,
      null,
      { ...google, email: 'cambio@example.test' },
      ahora,
      'entrar',
    );
    assert.equal((await sesion(retorno)).cuenta_id, titular.id);
    assert.equal((await sesion(await ingresarCorreo(db, null, datos, ahora))).cuenta_id, titular.id);
  });

  await t.test('cambiar de billetera con turno pendiente se bloquea y no se fusionan cuentas', async () => {
    const otra = await visita();
    await turno(otra.actor.id);
    await assert.rejects(ingresarGoogle(db, otra.actor, google, ahora, 'entrar'), { status: 409 });
    await assert.rejects(ingresarCorreo(db, otra.actor, datos, ahora), { status: 409 });
    await assert.rejects(registrarCorreo(db, otra.actor, datos, ahora), { status: 409 });
    await db.query("UPDATE piloto.feria_turnos SET estado='cancel' WHERE cliente_id=$1", [otra.actor.id]);
    await assert.rejects(ingresarGoogle(db, otra.actor, google, ahora, 'guardar'), { status: 409 });
    for (const r of [
      await ingresarGoogle(db, otra.actor, google, ahora, 'entrar'),
      await ingresarCorreo(db, otra.actor, datos, ahora),
    ]) {
      assert.equal(r.convertida, false);
      assert.equal((await sesion(r)).cuenta_id, actor.id);
    }
    assert.equal((await identificar(db, otra.cookie, ahora)).id, otra.actor.id);
    assert.equal(await cuenta(otra.actor.id), undefined);
  });

  await t.test('alta con Google e intentos simultáneos de convertir la misma billetera', async () => {
    const otra = await visita();
    const r = await Promise.allSettled(
      ['a', 'b'].map((sub) =>
        ingresarGoogle(db, otra.actor, { sub, email: sub + '@example.test' }, ahora, 'guardar'),
      ),
    );
    assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
    const alta = r.find((x) => x.status === 'fulfilled').value;
    assert.equal(alta.convertida, true);
    assert.equal((await sesion(alta)).cuenta_id, otra.actor.id);
    assert.equal(await identificar(db, otra.cookie, ahora), null);
    const perfil = await cuenta(otra.actor.id);
    assert.equal(perfil.password_hash, null);
    await assert.rejects(ingresarCorreo(db, null, { ...datos, email: perfil.email }, ahora), { status: 401 });
    const nuevo = await ingresarGoogle(db, null, { sub: 'z', email: 'z@example.test' }, ahora, 'entrar');
    assert.equal(nuevo.convertida, false);
    assert.ok((await sesion(nuevo)).cuenta_id);
  });

  await t.test(
    'migrar una cuenta anterior invalida todas sus claves y sesiones, sin tocar el personal',
    async () => {
      for (const id of ['p01c', 'p01r', 'organizacion']) {
        const persona = usuarios.find((u) => u.id === id);
        await assert.rejects(registrarCorreo(db, persona, datos, ahora), { status: 403 });
        await assert.rejects(ingresarCorreo(db, persona, datos, ahora), { status: 403 });
        await assert.rejects(ingresarGoogle(db, persona, google, ahora, 'guardar'), { status: 403 });
        await assert.rejects(ingresarGoogle(db, persona, google, ahora, 'vincular'), { status: 403 });
      }
      for (const id of ['v1', 'v2']) {
        const anterior = usuarios.find((u) => u.id === id);
        const previa = { sesion: nuevaClave() };
        await db.query('INSERT INTO piloto.sesiones(hash,cuenta_id,vence) VALUES ($1,$2,$3)', [
          digest(previa.sesion),
          id,
          new Date(+ahora + 60000),
        ]);
        await assert.rejects(ingresarGoogle(db, anterior, google, ahora, 'entrar'), { status: 403 });
        const email = id + '@example.test';
        const alta =
          id === 'v1'
            ? await registrarCorreo(db, anterior, { ...datos, email }, ahora)
            : await ingresarGoogle(db, anterior, { email, sub: id }, ahora, 'guardar');
        assert.equal((await sesion(alta)).cuenta_id, id);
        assert.equal(await sesion(previa), undefined);
        assert.notEqual((await cuenta(id)).clave_hash, digest(anterior.clave));
        assert.equal((await cuenta(id)).dni, anterior.dni);
        await assert.rejects(
          ingresarGoogle(db, anterior, { email: 'cambio@example.test', sub: 'cambio' }, ahora, 'guardar'),
          { status: 409 },
        );
      }
    },
  );

  await t.test('las verificaciones simultáneas tienen un límite y se liberan al terminar', async () => {
    const resultados = await Promise.allSettled(
      Array.from({ length: 5 }, () => ingresarCorreo(db, null, datos, ahora)),
    );
    assert.equal(resultados.filter((r) => r.status === 'fulfilled').length, 4);
    assert.equal(resultados.filter((r) => r.reason?.status === 429).length, 1);
    assert.equal((await sesion(await ingresarCorreo(db, null, datos, ahora))).cuenta_id, actor.id);
  });

  await t.test('se limitan los intentos fallidos por correo durante una ventana acotada', async () => {
    const email = 'sin-alta@example.test';
    for (let i = 0; i < 8; i++)
      await assert.rejects(ingresarCorreo(db, null, { ...datos, email }, ahora), { status: 401 });
    await assert.rejects(ingresarCorreo(db, null, { ...datos, email: email.toUpperCase() }, ahora), {
      status: 429,
    });
    const despues = new Date(+ahora + 600000);
    const alta = await registrarCorreo(db, null, { ...datos, email }, despues);
    assert.ok((await sesion(alta)).cuenta_id);
  });
});
