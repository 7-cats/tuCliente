import json
import secrets
import tempfile
import unittest
from hashlib import sha256
from pathlib import Path

import rotar


class Rotacion(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        self.archivo = self.dir / 'staff_hashes'
        self.tarjetas = self.dir / 'Accesos.html'
        self.clave = secrets.token_urlsafe(24)
        self.antes = {'p01r': sha256(self.clave.encode()).hexdigest(),
                      'p01c': secrets.token_hex(32), 'organizacion': secrets.token_hex(32)}
        self.archivo.write_text(json.dumps(self.antes))
        self.archivo.chmod(0o444)
        self.caja = '<section><b>Caja</b><br>01 · Tierra Roja</section>'
        self.tarjetas.write_text('<section><b>Responsable</b><br>01 · Tierra Roja<br>'
                                 f'<a href="/#acceso={self.clave}">QR</a><code>{self.clave}</code></section>' + self.caja)
        self.tarjetas.chmod(0o600)
        self.db = self.antes.copy()

    def cambiar(self, puesto, antes, despues):
        self.assertEqual(puesto, '01')
        self.assertEqual(self.db, antes)
        self.db = despues.copy()

    def test_solo_responsable(self):
        inode = self.archivo.stat().st_ino
        rotar.rotar(self.dir, '01', lambda: self.db, self.cambiar)
        self.assertEqual(self.archivo.stat().st_ino, inode)
        self.assertEqual(self.archivo.stat().st_mode & 0o777, 0o444)
        self.assertEqual(json.loads(self.archivo.read_text()), self.db)
        self.assertEqual([k for k in self.db if self.db[k] != self.antes[k]], ['p01r'])
        html = self.tarjetas.read_text()
        self.assertNotIn(self.clave, html)
        self.assertIn(self.caja, html)
        nueva = html.split('<code>')[1].split('</code>')[0]
        self.assertEqual(sha256(nueva.encode()).hexdigest(), self.db['p01r'])

    def test_reanuda_commit_incierto(self):
        def fallo(*args):
            self.cambiar(*args)
            raise TimeoutError()
        with self.assertRaises(TimeoutError):
            rotar.rotar(self.dir, '01', lambda: self.db, fallo)
        with self.assertRaises(ValueError):
            rotar.rotar(self.dir, '01', lambda: self.db, fallo)
        rotar.rotar(self.dir, '01', lambda: self.db, fallo, True)
        self.assertEqual(json.loads(self.archivo.read_text()), self.db)
        self.assertFalse((self.dir / '.rotacion.json').exists())

    def test_rechaza_desfase_o_rol_invalido(self):
        for p in ['00', '16', 'p01c', 'organizacion', '1']:
            with self.assertRaises(ValueError):
                rotar.rotar(self.dir, p, lambda: self.db, self.cambiar)
        with self.assertRaises(ValueError):
            rotar.rotar(self.dir, '01', lambda: {}, self.cambiar)
        self.assertEqual(self.db, self.antes)

    def test_sql_limita_cuenta_y_revoca_sesiones(self):
        consultas = []
        def ejecutar(sql, valores):
            consultas.append((sql, valores))
            return 'p01r'
        rotar.actualizar('01', self.antes, dict(self.antes, p01r=secrets.token_hex(32)), ejecutar)
        sql, valores = consultas[0]
        self.assertEqual(valores['cuenta'], 'p01r')
        self.assertIn('gestiona_promociones', sql)
        self.assertIn('DELETE FROM piloto.sesiones', sql)
        self.assertNotIn(self.clave, sql)

    def test_bloqueo_publicacion(self):
        script = Path(__file__).with_name('operar.sh').read_text()
        self.assertIn('[[ ! -e "$root/config/.rotacion.json" ]]', script)

    def test_rechaza_destino_distinto(self):
        with self.assertRaises(ValueError):
            rotar.validar_destino(self.dir, 'tcp://otro:2376', [])

    def test_exige_base_estandar_en_archivo_y_api(self):
        normal = 'PGDATABASE=tucliente'
        otra = 'PGDATABASE=tc_restore_ensayo'
        rotar.validar_base([normal], lambda *args: 'ok')
        for config in ([], [otra], [normal, otra]):
            with self.assertRaises(ValueError):
                rotar.validar_base(config, lambda *args: 'ok')
        with self.assertRaises(ValueError):
            rotar.validar_base([normal], lambda *args: '')
