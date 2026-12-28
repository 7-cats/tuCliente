-- La copia y las cifras de control usan el mismo instante aunque siga habiendo ventas.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS snapshot \gset
\setenv TC_SNAPSHOT :snapshot
\o control.tsv
\ir control.sql
\o
\! pg_dump --snapshot="$TC_SNAPSHOT" --format=custom --no-password --no-owner --no-acl --file=base.tmp && mv base.tmp base.dump
COMMIT;
