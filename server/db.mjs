import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import lockfile from 'proper-lockfile';
import { esquemaLiquidaciones } from './liquidaciones.mjs';
import { esquemaQr } from './qr.mjs';
import { esquemaReclamos } from './reclamos.mjs';

export const dataDir = resolve(process.env.PILOTO_DIRECTORIO || '.tucliente-piloto');

export async function abrirBase({ url = process.env.PILOT_DATABASE_URL, directorio = dataDir, memoria = false } = {}) {
  let db;
  if (url && !memoria) {
    const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
    // Los errores de clientes inactivos no deben tumbar el proceso ni exponer la URL.
    pool.on('error', e => console.error('PostgreSQL perdió una conexión inactiva', e.code || e.name));
    db = {
      query: (sql, params) => pool.query(sql, params), close: () => pool.end(),
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
          const result = await fn(client);
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally { client.release(); }
      },
    };
  } else {
    let liberar;
    if (!memoria) {
      const carpeta = join(directorio, 'postgres');
      await mkdir(carpeta, { recursive: true });
      // PGlite comparte disco entre conexiones HTTP de un único proceso.
      liberar = await lockfile.lock(carpeta, { stale: 15000, retries: { retries: 16, factor: 1, minTimeout: 1000 } });
    }
    try {
      const local = await PGlite.create(memoria ? 'memory://' : join(directorio, 'postgres'));
      db = {
        query: (sql, params) => local.query(sql, params),
        transaction: fn => local.transaction(fn),
        close: async () => { try { await local.close(); } finally { await liberar?.(); } },
      };
    } catch (e) {
      await liberar?.();
      throw e;
    }
  }
  const ddl = [
    'CREATE SCHEMA IF NOT EXISTS piloto',
    `CREATE TABLE IF NOT EXISTS piloto.locales (
      id text PRIMARY KEY, nombre text NOT NULL, punto integer NOT NULL CHECK (punto BETWEEN 1 AND 99999)
    )`,
    `CREATE TABLE IF NOT EXISTS piloto.cuentas (
      id text PRIMARY KEY, nombre text NOT NULL, clave_hash text NOT NULL UNIQUE,
      local_id text REFERENCES piloto.locales(id)
    )`,
    // En las bases anteriores esta restricción exigía un número de socio para cada cliente.
    'ALTER TABLE piloto.cuentas DROP CONSTRAINT IF EXISTS cuentas_check',
    `ALTER TABLE piloto.cuentas ADD COLUMN IF NOT EXISTS dni text
      CHECK (dni IS NULL OR (local_id IS NULL AND dni ~ '^[1-9][0-9]{0,7}$'))`,
    'CREATE UNIQUE INDEX IF NOT EXISTS cuentas_dni ON piloto.cuentas(dni) WHERE dni IS NOT NULL',
    'ALTER TABLE piloto.cuentas ADD COLUMN IF NOT EXISTS gestiona_promociones boolean NOT NULL DEFAULT false CHECK (NOT gestiona_promociones OR local_id IS NOT NULL)',
    'ALTER TABLE piloto.cuentas ADD COLUMN IF NOT EXISTS admin boolean NOT NULL DEFAULT false CHECK (NOT admin OR (local_id IS NULL AND dni IS NULL))',
    'ALTER TABLE piloto.cuentas ADD COLUMN IF NOT EXISTS habilitada boolean NOT NULL DEFAULT true',
    `ALTER TABLE piloto.locales
      ADD COLUMN IF NOT EXISTS activo boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS direccion text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS horarios text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS rubro text NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS latitud double precision,
      ADD COLUMN IF NOT EXISTS longitud double precision,
      ADD COLUMN IF NOT EXISTS cuit text,
      ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1`,
    'CREATE UNIQUE INDEX IF NOT EXISTS locales_emisor ON piloto.locales(cuit,punto) WHERE cuit IS NOT NULL',
    `CREATE TABLE IF NOT EXISTS piloto.actividad_admin (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      actor text NOT NULL REFERENCES piloto.cuentas(id), local_id text NOT NULL REFERENCES piloto.locales(id),
      accion text NOT NULL, fecha timestamptz NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS piloto.promociones (
      local_id text NOT NULL REFERENCES piloto.locales(id), id text NOT NULL, titulo text NOT NULL,
      detalle text NOT NULL, sellos integer NOT NULL CHECK (sellos > 0), activa boolean NOT NULL,
      revision integer NOT NULL DEFAULT 1, PRIMARY KEY (local_id,id)
    )`,
    String.raw`CREATE OR REPLACE FUNCTION piloto.nombre_busqueda(text) RETURNS text
      LANGUAGE sql IMMUTABLE STRICT AS $$
      SELECT lower(btrim(regexp_replace(regexp_replace(normalize($1, NFD), U&'[\0300-\036f]', '', 'g'), '[[:space:]]+', ' ', 'g')))
      $$`,
    'CREATE INDEX IF NOT EXISTS cuentas_nombre_busqueda ON piloto.cuentas(piloto.nombre_busqueda(nombre)) WHERE dni IS NOT NULL',
    `CREATE TABLE IF NOT EXISTS piloto.sesiones (
      hash text PRIMARY KEY, cuenta_id text NOT NULL REFERENCES piloto.cuentas(id), vence timestamptz NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS piloto.compras (
      id uuid PRIMARY KEY, local_id text NOT NULL REFERENCES piloto.locales(id),
      cajero_id text NOT NULL REFERENCES piloto.cuentas(id), cliente_id text NOT NULL REFERENCES piloto.cuentas(id),
      tipo text NOT NULL, punto integer NOT NULL, numero integer NOT NULL, emitido timestamptz NOT NULL,
      acreditado timestamptz NOT NULL, periodo date NOT NULL,
      pagado bigint NOT NULL CHECK (pagado > 0), aporte bigint NOT NULL,
      comision bigint NOT NULL CHECK (comision >= 0), credito bigint NOT NULL CHECK (credito >= 0),
      CHECK (aporte = comision + credito), UNIQUE(local_id, tipo, punto, numero)
    )`,
    'CREATE INDEX IF NOT EXISTS movimientos_cliente ON piloto.compras(cliente_id, acreditado DESC)',
    'CREATE INDEX IF NOT EXISTS movimientos_local ON piloto.compras(local_id, acreditado DESC)',
    `CREATE TABLE IF NOT EXISTS piloto.canjes (
      id text PRIMARY KEY, origen text NOT NULL CHECK (origen IN ('caja','cliente')),
      cliente_id text NOT NULL REFERENCES piloto.cuentas(id), local_id text NOT NULL REFERENCES piloto.locales(id),
      iniciador text NOT NULL REFERENCES piloto.cuentas(id), cajero_id text REFERENCES piloto.cuentas(id),
      promo_id text, revision integer, titulo text NOT NULL, detalle text NOT NULL,
      sellos integer NOT NULL CHECK (sellos > 0), importe bigint NOT NULL CHECK (importe > 0),
      codigo text UNIQUE, creado timestamptz NOT NULL, vence timestamptz NOT NULL,
      estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','confirmado','rechazado','cancelado')),
      resuelto timestamptz, tipo text, punto integer, numero integer, total bigint,
      CHECK (estado <> 'confirmado' OR (resuelto IS NOT NULL AND cajero_id IS NOT NULL AND numero IS NOT NULL))
    )`,
    'CREATE INDEX IF NOT EXISTS canjes_cliente ON piloto.canjes(cliente_id, estado, creado DESC)',
    'CREATE INDEX IF NOT EXISTS canjes_local ON piloto.canjes(local_id, estado, creado DESC)',
    ...esquemaLiquidaciones,
    ...esquemaQr,
    ...esquemaReclamos,
  ];
  try {
    for (const sql of ddl) await db.query(sql);
    // Solo una base efímera admite los ensayos de conciliación bancaria.
    Object.defineProperty(db, 'enMemoria', { value: Boolean(memoria) });
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
