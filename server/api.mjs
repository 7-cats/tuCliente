import { randomUUID } from 'node:crypto';
import { calcularCredito, SELLO_CENTAVOS } from '../shared/credito.mjs';
import { digest, nuevaClave } from './accesos.mjs';
import { normalizarDni } from './dni.mjs';
import { ErrorApi, exigir } from './error-api.mjs';
import { buscarCodigo, iniciarCanje, listarCanjes, resolverCanje } from './canjes.mjs';
import { atenderAdmin, registrarCambio } from './administracion.mjs';
import { asegurarPeriodoAbierto, atenderLiquidaciones } from './liquidaciones.mjs';
import { obtenerMetricas } from './metricas.mjs';
import { atenderQr } from './qr.mjs';
import { atenderReclamos, conciliarReclamos } from './reclamos.mjs';

const dia = 24 * 60 * 60 * 1000;
const tipos = ['Ticket', 'Factura A', 'Factura B', 'Factura C'];
function referencia(row) {
  return row.tipo + ' ' + String(row.punto).padStart(5, '0') + '-' + String(row.numero).padStart(8, '0');
}
function movimiento(row) {
  return { id: row.id, ticket: row.beneficio ? row.beneficio + ' · ' + referencia(row) : referencia(row), local: row.local, cliente: row.cliente,
    pagado: Number(row.pagado), credito: Number(row.credito), acreditado: row.acreditado };
}
const detalles = `SELECT c.*, l.nombre AS local, s.nombre AS cliente FROM piloto.compras c
  JOIN piloto.locales l ON l.id=c.local_id JOIN piloto.cuentas s ON s.id=c.cliente_id`;
const seleccionarCuenta = (feria) => `SELECT a.id,a.nombre,a.dni,a.local_id,a.gestiona_promociones,a.admin,l.nombre AS local,l.punto
  ${feria ? `, f.usuario, f.email IS NOT NULL AS con_correo, f.password_hash IS NOT NULL AS con_password,
    CASE WHEN f.cuenta_id IS NULL THEN NULL WHEN f.email IS NULL THEN 'usuario' WHEN f.google_sub IS NULL THEN 'correo'
    WHEN f.password_hash IS NULL THEN 'google' ELSE 'ambos' END AS acceso` : ''}
  FROM piloto.cuentas a LEFT JOIN piloto.locales l ON l.id=a.local_id
  ${feria ? 'LEFT JOIN piloto.feria_cuentas f ON f.cuenta_id=a.id' : ''}`;
const habilitada = ' AND a.habilitada AND (a.local_id IS NULL OR l.activo)';
function cuenta(a) {
  return { nombre: a.nombre, dni: a.dni, local: a.local, punto: a.punto, gestionaPromociones: a.gestiona_promociones,
    rol: a.admin ? 'admin' : a.local_id ? 'caja' : 'cliente' };
}
async function json(req, permiteFoto = false) {
  exigir(req.headers['content-type']?.split(';')[0] === 'application/json', 415, 'Enviá la solicitud como JSON.');
  const partes = [];
  let longitud = 0;
  for await (const chunk of req) {
    longitud += chunk.length;
    exigir(longitud <= (permiteFoto ? 248 * 1024 : 8192), 413, 'La solicitud es demasiado grande.');
    partes.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(partes).toString('utf8'));
  } catch { throw new ErrorApi(400, 'Revisá los datos enviados.'); }
  exigir(value && typeof value === 'object' && !Array.isArray(value), 400, 'Revisá los datos enviados.');
  // Solo se amplía el espacio correspondiente al JPEG en base64 de un beneficio.
  const foto = permiteFoto && value.kind === 'offer' && typeof value.photo === 'string' ? value.photo.length : 0;
  exigir(longitud - foto <= 8192, 413, 'La solicitud es demasiado grande.');
  return value;
}

const camposSocio = 'id AS "clienteId", nombre, right(dni,4) AS "terminacionDni"';
const tokenValido = valor => typeof valor === 'string' && /^[A-Za-z0-9_-]{32}$/.test(valor);

async function altaCliente(db, data) {
  const dni = normalizarDni(data.dni);
  const limpiar = valor => typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';
  const nombre = limpiar(data.nombre), apellido = limpiar(data.apellido);
  const completo = nombre + ' ' + apellido;
  exigir(dni && /\p{L}/u.test(nombre) && /\p{L}/u.test(apellido) && completo.length <= 100,
    400, 'Revisá el DNI, el nombre y el apellido. El nombre completo admite hasta 100 caracteres.');
  exigir(tokenValido(data.clave), 400, 'Falta la clave de la billetera.');
  const hash = digest(data.clave);
  const alta = await db.query(`INSERT INTO piloto.cuentas(id,nombre,dni,clave_hash) VALUES($1,$2,$3,$4)
    ON CONFLICT DO NOTHING RETURNING ` + camposSocio, [randomUUID(), completo, dni, hash]);
  if (alta.rows.length) return { cliente: alta.rows[0], entregarClave: true, creada: true };
  // Un reintento de esta caja puede completar la entrega de su propia clave.
  const row = (await db.query('SELECT ' + camposSocio + ', clave_hash=$2 AS propia FROM piloto.cuentas WHERE dni=$1', [dni, hash])).rows[0];
  exigir(row, 409, 'Volvé a buscar el DNI para iniciar el alta con una clave nueva.');
  const { propia, ...cliente } = row;
  return { cliente, entregarClave: propia, creada: false };
}

const camposPromo = 'id,titulo,detalle,sellos,activa,revision';
async function guardarPromo(db, local, data, actor, ahora) {
  const { id, sellos, activa, revision } = data;
  const titulo = typeof data.titulo === 'string' ? data.titulo.trim() : '';
  const detalle = typeof data.detalle === 'string' ? data.detalle.trim() : '';
  exigir(tokenValido(id) && titulo.length > 0 && titulo.length <= 80 && detalle.length <= 300
    && Number.isInteger(sellos) && sellos >= 1 && sellos <= 2147483647 && typeof activa === 'boolean'
    && Number.isInteger(revision) && revision >= 0, 400, 'Ingresá un beneficio y su precio en sellos enteros.');
  const valores = [local, id, titulo, detalle, sellos, activa];
  const sql = revision === 0
    ? 'INSERT INTO piloto.promociones(local_id,id,titulo,detalle,sellos,activa) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING'
    : 'UPDATE piloto.promociones SET titulo=$3,detalle=$4,sellos=$5,activa=$6,revision=revision+1 WHERE local_id=$1 AND id=$2 AND revision=$7';
  if (revision > 0) valores.push(revision);
  const guardada = (await db.query(sql + ' RETURNING ' + camposPromo, valores)).rows[0];
  if (guardada) {
    await registrarCambio(db,actor,local,(guardada.activa ? 'Publicó ' : 'Pausó ') + guardada.titulo,ahora);
    return guardada;
  }
  const actual = (await db.query('SELECT ' + camposPromo + ' FROM piloto.promociones WHERE local_id=$1 AND id=$2', [local, id])).rows[0];
  exigir(actual, 404, 'No encontramos esa promoción en tu local.');
  exigir(actual.titulo === titulo && actual.detalle === detalle && actual.sellos === sellos && actual.activa === activa,
    409, 'La promoción cambió. Volvé a abrirla para editar la versión actual.');
  return actual;
}

async function acreditar(db, actor, data, ahora, solicitado = ahora, calcular = calcularCredito, tipoCliente = 'dni') {
  const { clienteId, tipo, numero, pagado, emitido } = data;
  exigir(typeof clienteId === 'string' && clienteId.length > 0 && clienteId.length <= 100 && tipos.includes(tipo)
    && Number.isInteger(numero) && numero > 0 && numero <= 99999999, 400, 'Revisá el cliente y la referencia del ticket.');
  exigir(typeof emitido === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(emitido)
    && Number.isFinite(Date.parse(emitido)) && new Date(emitido).toISOString() === emitido.replace(/:(\d\d)Z$/, ':$1.000Z'),
    400, 'Revisá la fecha de emisión.');
  let importes;
  try { importes = calcular(pagado); } catch (e) { throw new ErrorApi(400, e.message); }
  exigir(importes.credito > 0, 400, 'El importe debe generar al menos un centavo de crédito.');
  // Solo el servidor de la feria puede seleccionar una billetera sin DNI.
  const buscarCliente = {
    invitado: 'SELECT a.id FROM piloto.cuentas a JOIN piloto.feria_invitados i ON i.cuenta_id=a.id WHERE a.id=$1 AND a.habilitada AND a.dni IS NULL AND a.local_id IS NULL AND NOT a.admin AND i.vence>$2',
    cuenta: 'SELECT a.id FROM piloto.cuentas a JOIN piloto.feria_cuentas f ON f.cuenta_id=a.id WHERE a.id=$1 AND a.habilitada AND a.local_id IS NULL AND NOT a.admin AND NOT a.gestiona_promociones',
    dni: 'SELECT id FROM piloto.cuentas WHERE id=$1 AND dni IS NOT NULL',
  };
  const cliente = (await db.query(buscarCliente[tipoCliente], tipoCliente === 'invitado' ? [clienteId,ahora] : [clienteId])).rows[0];
  exigir(cliente, 404, 'No encontramos al cliente.');
  const ref = [actor.local_id, tipo, actor.punto, numero];
  // Comparte el bloqueo del local con los canjes para validar el pago en dinero del mismo ticket.
  const vigente = await db.query(`SELECT l.id FROM piloto.locales l JOIN piloto.cuentas c ON c.local_id=l.id
    WHERE l.id=$1 AND l.activo AND c.id=$2 AND c.habilitada FOR NO KEY UPDATE OF l FOR SHARE OF c`, [actor.local_id,actor.id]);
  exigir(vigente.rows.length,403,'El local o la caja están deshabilitados.');
  async function existente() {
    const row = (await db.query(detalles + ' WHERE c.local_id=$1 AND c.tipo=$2 AND c.punto=$3 AND c.numero=$4', ref)).rows[0];
    if (!row) return null;
    exigir(row.cliente_id === cliente.id && Number(row.pagado) === pagado && +new Date(row.emitido) === Date.parse(emitido),
      409, 'Este ticket ya fue acreditado con otros datos. Revisá la referencia.');
    return { repetida: true, movimiento: movimiento(row) };
  }
  const previa = await existente();
  if (previa) return previa;
  const descuento = (await db.query(`SELECT min(total) AS total, sum(importe) FILTER (WHERE promo_id IS NULL) AS usado,
    bool_or(cliente_id<>$5) AS ajeno FROM piloto.canjes
    WHERE estado='confirmado' AND local_id=$1 AND tipo=$2 AND punto=$3 AND numero=$4`,[...ref,clienteId])).rows[0];
  exigir(!descuento.ajeno,409,'El canje del ticket corresponde a otra billetera.');
  exigir(descuento.total === null || pagado <= Number(descuento.total) - Number(descuento.usado),
    422, 'El importe para sumar crédito debe excluir la parte pagada con sellos.');
  const edad = solicitado.getTime() - Date.parse(emitido);
  exigir(edad >= 0, 422, 'La emisión del ticket está en el futuro.');
  exigir(edad <= dia, 422, 'Pasaron más de 24 horas desde la emisión del ticket.');
  await asegurarPeriodoAbierto(db, ahora);
  const id = randomUUID();
  const insert = await db.query(`INSERT INTO piloto.compras
    (id,local_id,tipo,punto,numero,cajero_id,cliente_id,emitido,acreditado,periodo,pagado,aporte,comision,credito)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,date_trunc('month', $9::timestamptz AT TIME ZONE 'America/Argentina/Buenos_Aires')::date,$10,$11,$12,$13)
    ON CONFLICT(local_id,tipo,punto,numero) DO NOTHING RETURNING id`,
    [id, ...ref, actor.id, cliente.id, emitido, ahora.toISOString(), pagado, importes.aporte, importes.comision, importes.credito]);
  if (!insert.rows.length) return existente();
  await conciliarReclamos(db,ref,clienteId,actor.id,ahora,pagado);
  return { repetida: false, movimiento: movimiento((await db.query(detalles + ' WHERE c.id=$1', [id])).rows[0]) };
}

export function crearApi(db, { reloj = () => new Date(), secure = false, feria = null, google = null } = {}) {
  const camposCuenta = seleccionarCuenta(feria);
  const prefijo = feria ? 'tc_feria=' : 'tc_sesion=';
  const prefijoInvitado = 'tc_feria_inv=';
  const prefijoGoogle = 'tc_feria_google=';
  const cookie = (valor, ttl, nombre = prefijo) => nombre + valor + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + ttl + (secure ? '; Secure' : '');
  return async function api(req, res, url) {
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };
    try {
      const ahora = reloj();
      if (req.method === 'POST' && req.headers.origin) {
        exigir(new URL(req.headers.origin).host === req.headers.host, 403, 'El origen de la solicitud no coincide.');
      }
      const leerCookie = nombre => (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(nombre))?.slice(nombre.length);
      const token = leerCookie(prefijo);
      if (feria && url.pathname === '/api/feria/alta' && req.method === 'POST') {
        return send(201, await feria.alta(db, await json(req)));
      }
      if (url.pathname === '/api/ingresar' && req.method === 'POST') {
        const { clave } = await json(req);
        exigir(typeof clave === 'string' && /^[A-Za-z0-9_-]{32}$/.test(clave), 401, 'La clave de acceso es incorrecta.');
        const nueva = nuevaClave();
        const actor = await db.transaction(async tx => {
          const hash = digest(clave);
          const acceso = (await tx.query('SELECT local_id FROM piloto.cuentas WHERE clave_hash=$1',[hash])).rows[0];
          if (acceso?.local_id) await tx.query('SELECT id FROM piloto.locales WHERE id=$1 FOR SHARE',[acceso.local_id]);
          const fila = (await tx.query(camposCuenta + ' WHERE a.clave_hash=$1' + habilitada + ' FOR SHARE OF a', [hash])).rows[0];
          exigir(fila,401,'La clave de acceso es incorrecta o está deshabilitada.');
          if (feria) {
            // Una tarjeta solo sirve hasta la primera activación. Leer después de adquirir el bloqueo.
            const activada = await tx.query('SELECT 1 FROM piloto.feria_cuentas WHERE cuenta_id=$1', [fila.id]);
            exigir(!activada.rows.length,401,'La clave de acceso es incorrecta o está deshabilitada.');
          }
          await tx.query('INSERT INTO piloto.sesiones(hash,cuenta_id,vence) VALUES($1,$2,$3)', [digest(nueva),fila.id,new Date(+ahora + dia).toISOString()]);
          return fila;
        });
        res.setHeader('Set-Cookie', cookie(nueva, 86400));
        return send(200, cuenta(actor));
      }
      if (url.pathname === '/api/salir' && req.method === 'POST') {
        await json(req);
        if (token) await db.query('DELETE FROM piloto.sesiones WHERE hash=$1', [digest(token)]);
        res.setHeader('Set-Cookie', cookie('', 0)); return send(200, {});
      }
      let actor = token && (await db.query(camposCuenta + ' JOIN piloto.sesiones se ON se.cuenta_id=a.id WHERE se.hash=$1 AND se.vence>$2' + habilitada,
        [digest(token), ahora.toISOString()])).rows[0];
      if (feria) {
        const invitado = leerCookie(prefijoInvitado);
        if (!actor) actor = await feria.identificar(db, invitado, ahora);
        if (actor?.renovar) res.setHeader('Set-Cookie', cookie(invitado, feria.duracion, prefijoInvitado));
        if (url.pathname === '/api/feria/invitado' && req.method === 'POST') {
          await json(req);
          if (!actor) {
            const nueva = await feria.iniciar(db, ahora);
            res.setHeader('Set-Cookie', cookie(nueva, feria.duracion, prefijoInvitado));
          }
          return send(200, { ok: true });
        }
        if (feria.rutasAcceso.includes(url.pathname) && req.method === 'POST') {
          const result = await feria.acceso({
            db, actor, ruta: url.pathname, datos: await json(req), ahora, google, intento: leerCookie(prefijoGoogle), token,
          });
          const cookies = [];
          if (result.convertida) cookies.push(cookie('', 0, prefijoInvitado));
          else if (actor?.renovar) cookies.push(cookie(invitado, feria.duracion, prefijoInvitado));
          if (result.intento) cookies.push(cookie(result.intento, 600, prefijoGoogle));
          if (result.sesion) cookies.push(cookie(result.sesion, 86400));
          if ((result.sesion || result.vinculada) && leerCookie(prefijoGoogle)) cookies.push(cookie('', 0, prefijoGoogle));
          if (cookies.length) res.setHeader('Set-Cookie', cookies);
          if (result.inicio) return send(200, result.inicio);
          return send(200, { ok: true });
        }
      }
      exigir(actor, 401, feria ? 'Ingresá o continuá como invitado.' : 'Ingresá con tu clave para continuar.');
      if (req.method === 'GET' && url.pathname === '/api/sesion') return send(200, cuenta(actor));
      const ruta = url.pathname, metodo = req.method;
      if (feria) {
        if (ruta === '/api/feria/cobros' && ['GET', 'POST'].includes(metodo)) {
          const datos = metodo === 'POST' ? await json(req) : null;
          return send(200, await feria.cobros({ db, actor, datos, reloj }));
        }
        if (ruta === '/api/feria/foto' && metodo === 'GET') {
          const { datos, etag } = await feria.foto(db, actor, url.searchParams, req.headers['if-none-match']);
          res.writeHead(datos ? 200 : 304, {
            'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-cache', ETag: etag,
          });
          return res.end(datos);
        }
        exigir(ruta === '/api/feria' && ['GET', 'POST'].includes(metodo), 404, 'Operación fuera de la feria.');
        const datos = metodo === 'POST' ? await json(req, !!actor.local_id && actor.gestiona_promociones) : null;
        const estado = await feria.atender({ db, actor, datos, reloj, acreditar, ed: url.searchParams.get('ed') });
        if (metodo === 'GET') estado.cuenta = feria.perfil(actor, token);
        if (metodo === 'GET' && estado.role === 'Visitante') estado.googleDisponible = !!google;
        return send(200, estado);
      }
      const parametros = Object.fromEntries(url.searchParams);
      if (ruta === '/api/metricas' && metodo === 'GET') {
        exigir(actor.admin || actor.gestiona_promociones,403,'Solo los responsables pueden ver las métricas.');
        return send(200,await obtenerMetricas(db,actor,parametros,ahora));
      }
      if (ruta === '/api/promociones') {
        exigir(actor.admin || actor.gestiona_promociones, 403, 'Esta cuenta no administra las promociones del local.');
        const local = actor.admin ? parametros.local : actor.local_id;
        exigir(local && (await db.query('SELECT id FROM piloto.locales WHERE id=$1',[local])).rows.length,404,'Elegí un comercio registrado.');
        if (metodo === 'GET') return send(200, (await db.query('SELECT ' + camposPromo + ' FROM piloto.promociones WHERE local_id=$1 ORDER BY activa DESC,titulo,id', [local])).rows);
        if (metodo === 'POST') {
          const datos = await json(req);
          const promo = await db.transaction(tx => guardarPromo(tx,local,datos,actor,ahora));
          return send(200,promo);
        }
      }
      const secciones = new Map([['admin', atenderAdmin], ['liquidaciones', atenderLiquidaciones],
        ['qr', atenderQr], ['reclamos', atenderReclamos]]);
      const atender = secciones.get(ruta.split('/')[2]);
      if (atender) {
        const datos = metodo === 'POST' ? await json(req) : parametros;
        return send(200,await atender({ db,actor,ruta,metodo,datos,ahora,reloj,acreditar }));
      }
      exigir(!actor.admin,403,'Usá una sesión de caja o de cliente para operar.');
      if (url.pathname === '/api/canjes' && req.method === 'POST') return send(200, await iniciarCanje(db,actor,await json(req),reloj));
      if (url.pathname === '/api/canjes/resolver' && req.method === 'POST') return send(200, await resolverCanje(db,actor,await json(req),reloj));
      if (url.pathname === '/api/canjes/codigo' && req.method === 'POST') return send(200, await buscarCodigo(db,actor,await json(req),ahora));
      if (url.pathname === '/api/canjes/caja' && req.method === 'GET') {
        exigir(actor.local_id,403,'Ingresá desde la caja del local.');
        const promociones = (await db.query('SELECT ' + camposPromo + ' FROM piloto.promociones WHERE local_id=$1 AND activa ORDER BY titulo,id', [actor.local_id])).rows;
        return send(200,{ promociones, canjes: await listarCanjes(db,actor,ahora) });
      }
      if (req.method === 'GET' && url.pathname === '/api/billetera') {
        exigir(!actor.local_id, 403, 'Esta operación requiere una cuenta de cliente.');
        const billetera = await db.transaction(async tx => {
          // Si llega una aprobación durante la lectura, el canje y su débito se muestran juntos.
          await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
          const rows = (await tx.query(`SELECT m.*,l.nombre AS local,a.nombre AS cliente,sum(m.credito) OVER () AS saldo
            FROM piloto.movimientos_billetera m JOIN piloto.locales l ON l.id=m.local_id JOIN piloto.cuentas a ON a.id=m.cliente_id
            WHERE m.cliente_id=$1 ORDER BY m.acreditado DESC,m.id LIMIT 30`, [actor.id])).rows;
          const promociones = (await tx.query(`SELECT p.id,p.local_id AS "localId",l.nombre AS local,p.titulo,p.detalle,p.sellos,p.revision
            FROM piloto.promociones p JOIN piloto.locales l ON l.id=p.local_id WHERE p.activa AND l.activo ORDER BY l.nombre,p.sellos,p.titulo,p.id`)).rows;
          const locales = (await tx.query('SELECT id,nombre,rubro,direccion,horarios,latitud,longitud FROM piloto.locales WHERE activo ORDER BY nombre,id')).rows;
          return { saldo: Number(rows[0]?.saldo || 0), valorSello: SELLO_CENTAVOS, movimientos: rows.map(movimiento), promociones,
            locales, canjes: await listarCanjes(tx,actor,ahora) };
        });
        return send(200, billetera);
      }
      exigir(actor.local_id, 403, 'Esta operación requiere una cuenta de caja.');
      if (req.method === 'POST' && url.pathname === '/api/clientes') {
        const result = await altaCliente(db, await json(req));
        return send(result.creada ? 201 : 200, result);
      }
      if (req.method === 'GET' && url.pathname === '/api/caja') {
        const rows = (await db.query(detalles + ' WHERE c.local_id=$1 AND c.punto=$2 ORDER BY c.acreditado DESC,c.id LIMIT 30', [actor.local_id, actor.punto])).rows;
        return send(200, { movimientos: rows.map(movimiento) });
      }
      if (req.method === 'POST' && url.pathname === '/api/socio') {
        const { dni, nombre } = await json(req);
        exigir((dni != null) !== (nombre != null), 400, 'Ingresá el DNI o el nombre completo.');
        const valor = dni != null ? normalizarDni(dni) : nombre;
        exigir(typeof valor === 'string' && valor.trim().length > 0 && valor.length <= 100, 400,
          dni != null ? 'Ingresá un DNI válido, con o sin puntos.' : 'Ingresá el nombre completo.');
        const filtro = dni != null ? 'dni=$1' : 'piloto.nombre_busqueda(nombre)=piloto.nombre_busqueda($1)';
        const rows = (await db.query('SELECT ' + camposSocio + ' FROM piloto.cuentas WHERE dni IS NOT NULL AND ' + filtro + ' LIMIT 2', [valor])).rows;
        exigir(rows.length, 404, 'No encontramos al cliente. Revisá los datos.');
        exigir(rows.length === 1, 409, 'Hay más de un cliente con ese nombre. Pedile el DNI para identificarlo.');
        return send(200, rows[0]);
      }
      if (req.method === 'POST' && url.pathname === '/api/compras') {
        const data = await json(req);
        const result = await db.transaction(tx => acreditar(tx, actor, data, ahora));
        return send(result.repetida ? 200 : 201, result);
      }
      throw new ErrorApi(404, 'No encontramos esa operación.');
    } catch (e) {
      if (!(e instanceof ErrorApi)) console.error('Error de API', e.message);
      send(e instanceof ErrorApi ? e.status : 500, { error: e instanceof ErrorApi ? e.message : 'No se pudo completar la operación. Volvé a intentar.' });
    }
  };
}
