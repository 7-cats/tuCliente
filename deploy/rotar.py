"""Recuperar el acceso de personal de la feria. No publica ni imprime claves."""
import argparse
import fcntl
import hashlib
import json
import os
import re
import secrets
import stat
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path

PUESTOS = [f'{i:02}' for i in range(1, 16)]
PERSONAL = ['superadmin', 'organizacion'] + [f'p{p}{rol}' for p in PUESTOS for rol in ('r', 'c')]


def exigir(ok):
    if not ok:
        raise ValueError('Estado inesperado')


def guardar(path, texto):
    # El archivo temporal nace privado en el mismo sistema de archivos.
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(texto.encode())
            f.flush()
            os.fsync(f.fileno())
            os.replace(tmp, path)
            sincronizar(path.parent)
        finally:
            tmp.unlink(missing_ok=True)


def sincronizar(d):
    fd = os.open(d, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def publicar(d, datos):
    # Compose monta este archivo por inodo. No reemplazarlo por rename.
    path = d / 'staff_hashes'
    path.chmod(0o600)
    try:
        with path.open('r+b') as f:
            f.write(json.dumps(datos, separators=(',', ':')).encode())
            f.truncate()
            f.flush()
            os.fsync(f.fileno())
    finally:
        path.chmod(0o444)
    exigir(json.loads(path.read_bytes()) == datos)


def archivo_tarjetas(cuenta):
    return 'Superadmin.html' if cuenta == 'superadmin' else 'Accesos.html'


def preparar(d, cuenta, antes):
    exigir(cuenta in PERSONAL and cuenta in antes)
    nueva = secrets.token_urlsafe(24)
    html = (d / archivo_tarjetas(cuenta)).read_text()
    if cuenta == 'superadmin':
        # Hay dos plantillas de esta tarjeta, con un único acceso en ambas.
        exigir('Superadmin' in html)
        cuerpo = html
        prefijo = ('<!doctype html><meta charset="utf-8"><title>TuCliente · Acceso interno</title>'
                   '<h1>Seven Cats · Superadmin</h1><p>Acceso privado. No lo compartas con la feria.</p>')
        sufijo = ''
    else:
        if cuenta == 'organizacion':
            inicio = '<section><b>Organización</b><br>Organización<br>'
        else:
            rol = 'Responsable' if cuenta.endswith('r') else 'Caja'
            inicio = f'<section><b>{rol}</b><br>{cuenta[1:3]} · '
        exigir(html.count(inicio) == 1)
        prefijo, resto = html.split(inicio)
        tarjeta, sufijo = resto.split('</section>', 1)
        prefijo += inicio
        sufijo = '</section>' + sufijo
        if cuenta == 'organizacion':
            cuerpo = tarjeta
        else:
            nombre, cuerpo = tarjeta.split('<br>', 1)
            exigir('<' not in nombre)
            prefijo += nombre + '<br>'
        exigir('<section>' not in cuerpo)
    vieja, = re.findall(r'<code>([a-zA-Z0-9_-]{32})</code>', cuerpo)
    exigir(hashlib.sha256(vieja.encode()).hexdigest() == antes[cuenta])
    despues = dict(antes, **{cuenta: hashlib.sha256(nueva.encode()).hexdigest()})
    html = prefijo + f'Usuario {cuenta}<br>Código de activación<code>{nueva}</code>' + sufijo
    return dict(cuenta=cuenta, antes=antes, despues=despues, html=html)


def rotar(d, puesto, leer, cambiar, reanudar=False):
    exigir(puesto in PUESTOS)
    recuperar(d, 'p' + puesto + 'r', leer, lambda _, a, b: cambiar(puesto, a, b), reanudar)


def recuperar(d, cuenta, leer, cambiar, reanudar=False):
    exigir(cuenta in PERSONAL)
    exigir(d.stat().st_mode & 0o077 == 0)
    tarjetas = d / archivo_tarjetas(cuenta)
    for nombre in ('staff_hashes', tarjetas.name):
        st = (d / nombre).lstat()
        exigir(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_uid == os.getuid())
    pendiente = d / '.rotacion.json'
    exigir(pendiente.exists() == reanudar)
    actual = leer()
    if reanudar:
        plan = json.loads(pendiente.read_bytes())
        # El formato anterior de rotar.py identificaba al responsable por número.
        if 'cuenta' not in plan:
            exigir(plan.get('puesto') in PUESTOS)
            plan['cuenta'] = 'p' + plan['puesto'] + 'r'
        exigir(plan['cuenta'] == cuenta)
    else:
        exigir(actual == json.loads((d / 'staff_hashes').read_bytes()))
        plan = preparar(d, cuenta, actual)
    antes, despues = plan['antes'], plan['despues']
    exigir(antes[cuenta] != despues[cuenta] and despues == {**antes, cuenta: despues[cuenta]})
    exigir(len(set(despues.values())) == len(despues))
    if not reanudar:
        guardar(pendiente, json.dumps(plan))
    # Ante un COMMIT de resultado incierto, consultar la base y completar
    # la misma operación. Nunca generar otra clave durante la recuperación.
    if actual == antes:
        cambiar(cuenta, actual, despues)
    exigir(leer() == despues)
    publicar(d, despues)
    guardar(tarjetas, plan['html'])
    exigir(tarjetas.read_text() == plan['html'])
    pendiente.unlink()
    sincronizar(d)


def psql(sql, valores=None):
    # Solo identificadores y hashes validados por stdin. Nunca la clave.
    cabecera = ''
    for k, v in (valores or {}).items():
        exigir(re.fullmatch('[a-z0-9]+', v))
        cabecera += f'\\set {k} {v}\n'
    resultado = subprocess.run(
        ['docker', '--context', 'rootless', 'exec', '-i', 'tucliente-feria-db-1',
         'psql', '-XqAtw', '-v', 'ON_ERROR_STOP=1', '-U', 'tucliente_api', '-d', 'tucliente'],
        input=cabecera + sql, capture_output=True, check=True, text=True, timeout=25)
    return resultado.stdout.strip()


def leer():
    return json.loads(psql('SELECT json_object_agg(id, clave_hash) FROM piloto.cuentas '
                           'WHERE admin OR local_id IS NOT NULL;'))


def actualizar(puesto, antes, despues, ejecutar=psql):
    exigir(puesto in PUESTOS)
    actualizar_cuenta('p' + puesto + 'r', antes, despues, ejecutar)


def actualizar_cuenta(cuenta, antes, despues, ejecutar=psql):
    exigir(cuenta in PERSONAL)
    # \gset exige exactamente una fila. Sin coincidencia psql aborta y
    # la desconexión revierte la transacción antes de borrar sesiones.
    resultado = ejecutar(r"""
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '8s';
UPDATE piloto.cuentas SET clave_hash = :'nueva'
 WHERE id = :'cuenta' AND clave_hash = :'anterior' AND habilitada AND dni IS NULL
 AND ((admin AND local_id IS NULL AND NOT gestiona_promociones AND id IN ('organizacion','superadmin'))
      OR (NOT admin AND local_id IS NOT NULL
          AND id = local_id || CASE WHEN gestiona_promociones THEN 'r' ELSE 'c' END))
 RETURNING id AS modificada
\gset
SELECT to_regclass('piloto.feria_cuentas') IS NOT NULL AS con_perfiles
\gset
\if :con_perfiles
DELETE FROM piloto.feria_cuentas WHERE cuenta_id = :'modificada';
\endif
DELETE FROM piloto.sesiones WHERE cuenta_id = :'modificada';
COMMIT;
SELECT :'modificada';
""", dict(cuenta=cuenta, anterior=antes[cuenta], nueva=despues[cuenta]))
    exigir(resultado == cuenta)


def validar_destino(d, endpoint, montajes):
    exigir(endpoint == f'unix:///run/user/{os.getuid()}/docker.sock')
    exigir(any(m['Destination'] == '/run/secrets/api_password' and not m['RW']
               and m['Source'] == str(d / 'api_password') for m in montajes))


def docker(*args):
    return subprocess.run(['docker', '--context', 'rootless', *args], text=True,
                          capture_output=True, check=True, timeout=10).stdout.strip()


def validar_base(config, ejecutar=docker):
    # psql usa la base estándar. Una restauración puede haber activado otra.
    exigir([linea for linea in config if linea.startswith('PGDATABASE=')] == ['PGDATABASE=tucliente'])
    formato = '{{range .Config.Env}}{{if eq . "PGDATABASE=tucliente"}}ok{{end}}{{end}}'
    exigir(ejecutar('inspect', '--format', formato, 'tucliente-feria-api-1') == 'ok')


@contextmanager
def entorno():
    """Excluir publicaciones y cambios de accesos mientras se verifica y modifica esta instalación."""
    root = Path.home() / 'feria'
    d = root / 'config'
    os.umask(0o077)
    with (root / 'publicar.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        exigir(not (root / 'pendiente').exists())
        config = (d / 'feria.env').read_text().splitlines()
        exigir('FERIA_SECRETS_DIR=' + str(d) in config)
        endpoint = docker('context', 'inspect', 'rootless', '--format', '{{.Endpoints.docker.Host}}')
        exigir(endpoint == f'unix:///run/user/{os.getuid()}/docker.sock')
        mounts = docker('inspect', '--format', '{{json .Mounts}}', 'tucliente-feria-db-1')
        validar_destino(d, endpoint, json.loads(mounts))
        validar_base(config)
        yield d, config


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    destino = parser.add_mutually_exclusive_group(required=True)
    destino.add_argument('puesto', nargs='?', choices=PUESTOS, help='Responsable del puesto')
    destino.add_argument('--cuenta', choices=PERSONAL, metavar='USUARIO',
                         help='superadmin, organizacion, p01r, p01c, …, p15r, p15c')
    parser.add_argument('--reanudar', action='store_true')
    args = parser.parse_args()
    cuenta = args.cuenta or 'p' + args.puesto + 'r'
    with entorno() as (d, _):
        recuperar(d, cuenta, leer, actualizar_cuenta, args.reanudar)
    print(f'Acceso actualizado. Consultá solo la tarjeta de {cuenta} en {archivo_tarjetas(cuenta)}.')


if __name__ == '__main__':
    try:
        main()
    except Exception:
        sys.exit('Operación incompleta. Revisá el entorno y si existe config/.rotacion.json, '
                 'usá --reanudar con la misma cuenta y herramienta antes de desplegar.')
