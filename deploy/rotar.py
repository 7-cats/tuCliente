"""Rotación local del responsable de feria. No publica ni imprime claves."""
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


def preparar(d, puesto, antes):
    cuenta = 'p' + puesto + 'r'
    nueva = secrets.token_urlsafe(24)
    html = (d / 'Accesos.html').read_text()
    inicio = '<section><b>Responsable</b><br>' + puesto + ' · '
    exigir(html.count(inicio) == 1)
    prefijo, resto = html.split(inicio)
    tarjeta, sufijo = resto.split('</section>', 1)
    nombre, cuerpo = tarjeta.split('<br>', 1)
    exigir('<' not in nombre and '<section>' not in cuerpo)
    vieja, = re.findall(r'<code>([a-zA-Z0-9_-]{32})</code>', cuerpo)
    exigir(hashlib.sha256(vieja.encode()).hexdigest() == antes[cuenta])
    despues = dict(antes, **{cuenta: hashlib.sha256(nueva.encode()).hexdigest()})
    html = prefijo + inicio + nombre + '<br><code>' + nueva + '</code></section>' + sufijo
    return dict(puesto=puesto, antes=antes, despues=despues, html=html)


def rotar(d, puesto, leer, cambiar, reanudar=False):
    exigir(re.fullmatch(r'0[1-9]|1[0-5]', puesto))
    exigir(d.stat().st_mode & 0o077 == 0)
    for nombre in ('staff_hashes', 'Accesos.html'):
        st = (d / nombre).lstat()
        exigir(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_uid == os.getuid())
    pendiente = d / '.rotacion.json'
    exigir(pendiente.exists() == reanudar)
    actual = leer()
    if reanudar:
        plan = json.loads(pendiente.read_bytes())
        exigir(plan['puesto'] == puesto)
    else:
        exigir(actual == json.loads((d / 'staff_hashes').read_bytes()))
        plan = preparar(d, puesto, actual)
        guardar(pendiente, json.dumps(plan))
    # Ante un COMMIT de resultado incierto, consultar la base y completar
    # la misma operación. Nunca generar otra clave durante la recuperación.
    if actual == plan['antes']:
        cambiar(puesto, actual, plan['despues'])
    exigir(leer() == plan['despues'])
    publicar(d, plan['despues'])
    guardar(d / 'Accesos.html', plan['html'])
    exigir((d / 'Accesos.html').read_text() == plan['html'])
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
    cuenta = 'p' + puesto + 'r'
    # \gset exige exactamente una fila. Sin coincidencia psql aborta y
    # la desconexión revierte la transacción antes de borrar sesiones.
    resultado = ejecutar(r"""
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '8s';
UPDATE piloto.cuentas SET clave_hash = :'nueva'
 WHERE id = :'cuenta' AND local_id = :'local' AND clave_hash = :'anterior'
 AND habilitada AND gestiona_promociones AND NOT admin
 RETURNING id AS modificada
\gset
DELETE FROM piloto.sesiones WHERE cuenta_id = :'modificada';
COMMIT;
SELECT :'modificada';
""", dict(cuenta=cuenta, local='p' + puesto, anterior=antes[cuenta], nueva=despues[cuenta]))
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
    parser.add_argument('puesto', choices=[f'{i:02}' for i in range(1, 16)])
    parser.add_argument('--reanudar', action='store_true')
    args = parser.parse_args()
    with entorno() as (d, _):
        rotar(d, args.puesto, leer, actualizar, args.reanudar)
    print('Acceso actualizado. Consultá solo la tarjeta Responsable ' + args.puesto + ' en Accesos.html.')


if __name__ == '__main__':
    try:
        main()
    except Exception:
        sys.exit('Operación incompleta. Revisá el entorno y si existe config/.rotacion.json, '
                 'usá --reanudar con el mismo puesto antes de desplegar.')
