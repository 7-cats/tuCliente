#!/bin/sh
set -eu
# Solo se ejecuta en un volumen vacío. Las claves se leen dentro de PostgreSQL.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname tucliente <<'SQL'
DO $bootstrap$
BEGIN
  EXECUTE format('CREATE ROLE tucliente_api LOGIN PASSWORD %L', btrim(pg_read_file('/run/secrets/api_password'), E'\n\r '));
  EXECUTE format('CREATE ROLE tucliente LOGIN CREATEDB PASSWORD %L', btrim(pg_read_file('/run/secrets/db_password'), E'\n\r '));
END
$bootstrap$;
GRANT tucliente_api TO tucliente;
ALTER DATABASE tucliente OWNER TO tucliente_api;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
