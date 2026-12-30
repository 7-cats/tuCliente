"""Dar de alta el acceso interno de Seven Cats en una feria ya actualizada."""
import argparse
import hashlib
import json
import os
import re
import secrets
import stat
import sys

import rotar
from rotar import exigir


def insertar(nueva, ejecutar=rotar.psql):
    # No sustituir una cuenta, ni siquiera si su nombre coincide.
    resultado = ejecutar(r"""
BEGIN;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '8s';
INSERT INTO piloto.cuentas (id,nombre,clave_hash,admin)
 VALUES ('superadmin','Seven Cats',:'nueva',true)
 RETURNING id AS nueva_cuenta
\gset
COMMIT;
SELECT :'nueva_cuenta';
""", dict(nueva=nueva))
    exigir(resultado == 'superadmin')


def provisionar(d, host, leer, alta, reanudar=False):
    exigir(re.fullmatch(r'(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}', host))
    exigir(d.stat().st_mode & 0o077 == 0)
    archivo = d / 'staff_hashes'
    st = archivo.lstat()
    exigir(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and st.st_uid == os.getuid())
    tarjeta = d / 'Superadmin.html'
    # operar.sh reconoce este registro y bloquea la publicación hasta completar el alta.
    pendiente = d / '.rotacion.json'
    exigir(pendiente.exists() == reanudar)
    actual = leer()
    if reanudar:
        plan = json.loads(pendiente.read_bytes())
        exigir(plan['puesto'] == 'superadmin' and plan['host'] == host)
    else:
        exigir(not tarjeta.exists() and not tarjeta.is_symlink())
        exigir(actual == json.loads(archivo.read_bytes()))
        plan = dict(puesto='superadmin', host=host, antes=actual, clave=secrets.token_urlsafe(24))
    antes, clave = plan['antes'], plan['clave']
    puestos = {f'p{i:02}{rol}' for i in range(1, 16) for rol in ('c', 'r')}
    exigir(set(antes) == puestos | {'organizacion'})
    exigir(re.fullmatch(r'[A-Za-z0-9_-]{32}', clave))
    despues = dict(antes, superadmin=hashlib.sha256(clave.encode()).hexdigest())
    exigir(len(set(despues.values())) == len(despues))
    if not reanudar:
        rotar.guardar(pendiente, json.dumps(plan))
    if actual == antes:
        alta(despues['superadmin'])
    exigir(leer() == despues)
    # El acceso operativo y el montaje de Compose se conservan. El secreto nunca va al servidor web.
    rotar.publicar(d, despues)
    html = ('<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">'
            '<title>TuCliente · Acceso interno</title><h1>Seven Cats · Superadmin</h1>'
            '<p>Acceso privado a toda la red. No lo compartas con la feria.</p>'
            f'<p><a href="https://{host}/#acceso={clave}">Abrir panel de Seven Cats</a></p>'
            f'<code>{clave}</code>')
    rotar.guardar(tarjeta, html)
    exigir(tarjeta.read_text() == html)
    pendiente.unlink()
    rotar.sincronizar(d)


def validar_version(d, config, ejecutar=rotar.docker):
    raiz = d.parent
    sha = (raiz / 'actual').read_text().strip()
    exigir(re.fullmatch('[a-f0-9]{40}', sha))
    exigir((raiz / 'releases' / sha / 'deploy' / 'provisionar_superadmin.py').is_file())
    api = 'tucliente-feria-api-1'
    imagen = ejecutar('inspect', '--format', '{{.Config.Image}}', api)
    exigir(imagen == 'tucliente-feria-api:' + sha)
    montajes = json.loads(ejecutar('inspect', '--format', '{{json .Mounts}}', api))
    exigir(any(m['Destination'] == '/run/secrets/staff_hashes' and not m['RW']
               and m['Source'] == str(d / 'staff_hashes') for m in montajes))
    host, = [linea.split('=', 1)[1] for linea in config if linea.startswith('FERIA_DOMAIN=')]
    exigir(ejecutar('exec', api, 'printenv', 'FERIA_DOMAIN') == host)
    return host


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--reanudar', action='store_true')
    args = parser.parse_args()
    with rotar.entorno() as (d, config):
        host = validar_version(d, config)
        provisionar(d, host, rotar.leer, insertar, args.reanudar)
    print('Acceso interno disponible en config/Superadmin.html. Conservalo fuera de la feria.')


if __name__ == '__main__':
    try:
        main()
    except Exception:
        sys.exit('Alta incompleta. Revisá la instalación y los accesos existentes. Si quedó una '
                 'operación pendiente, reanudala con su herramienta antes de desplegar.')
