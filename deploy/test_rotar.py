import json
import re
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
        self.claves = {k: secrets.token_urlsafe(24) for k in rotar.PERSONAL}
        self.claves['p01r'] = self.clave
        self.antes = {k: sha256(v.encode()).hexdigest() for k, v in self.claves.items()}
        self.archivo.write_text(json.dumps(self.antes))
        self.archivo.chmod(0o444)
        def tarjeta(cuenta, rol, nombre):
            clave = self.claves[cuenta]
            return (f'<section><b>{rol}</b><br>{nombre}<br>'
                    f'<a href="/#acceso={clave}">QR</a><code>{clave}</code></section>')
        self.caja = tarjeta('p01c', 'Caja', '01 · Tierra Roja')
        self.tarjetas.write_text(tarjeta('p01r', 'Responsable', '01 · Tierra Roja') + self.caja
                                 + tarjeta('organizacion', 'Organización', 'Organización')
                                 + tarjeta('p15c', 'Caja', '15 · Prueba'))
        self.tarjetas.chmod(0o600)
        self.interna = self.dir / 'Superadmin.html'
        self.interna.write_text(tarjeta('superadmin', 'Superadmin', 'Seven Cats'))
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
        # También se puede terminar una rotación iniciada por la versión anterior.
        pendiente = self.dir / '.rotacion.json'
        plan = json.loads(pendiente.read_text())
        plan['puesto'] = plan.pop('cuenta')[1:3]
        pendiente.write_text(json.dumps(plan))
        with self.assertRaises(ValueError):
            rotar.rotar(self.dir, '01', lambda: self.db, fallo)
        with self.assertRaises(ValueError):
            rotar.recuperar(self.dir, 'p01c', lambda: self.db, fallo, True)
        rotar.rotar(self.dir, '01', lambda: self.db, fallo, True)
        self.assertEqual(json.loads(self.archivo.read_text()), self.db)
        self.assertFalse(pendiente.exists())

    def test_recuperar_personal_sin_mezclar_tarjetas(self):
        for cuenta in ('p15c', 'organizacion', 'superadmin', 'p01c', 'p01r', 'superadmin', 'p01c'):
            interna = cuenta == 'superadmin'
            destino, otra = (self.interna, self.tarjetas) if interna else (self.tarjetas, self.interna)
            previa, intocable = destino.read_text(), otra.read_text()
            def cambiar(usuario, antes, despues):
                self.assertEqual(usuario, cuenta)
                self.assertEqual(antes, self.db)
                self.assertEqual([k for k in antes if antes[k] != despues[k]], [cuenta])
                self.db = despues.copy()
            rotar.recuperar(self.dir, cuenta, lambda: self.db, cambiar)
            html = destino.read_text()
            self.assertEqual(destino.stat().st_mode & 0o777, 0o600)
            self.assertEqual(otra.read_text(), intocable)
            self.assertNotIn(self.claves[cuenta], html)
            self.assertIn('Usuario ' + cuenta, html)
            nueva, = set(re.findall('<code>(.*?)</code>', html)) - set(re.findall('<code>(.*?)</code>', previa))
            self.assertEqual(sha256(nueva.encode()).hexdigest(), self.db[cuenta])
            self.assertNotIn(nueva, intocable)
            self.claves[cuenta] = nueva

    def test_superadmin_provisionado_y_reanudacion(self):
        clave = self.claves['superadmin']
        self.interna.write_text('<h1>Seven Cats · Superadmin</h1>'
                                f'<a href="/#acceso={clave}">Abrir</a><code>{clave}</code>')
        def fallo(usuario, antes, despues):
            self.db = despues.copy()
            raise TimeoutError()
        with self.assertRaises(TimeoutError):
            rotar.recuperar(self.dir, 'superadmin', lambda: self.db, fallo)
        with self.assertRaises(ValueError):
            rotar.recuperar(self.dir, 'organizacion', lambda: self.db, fallo, True)
        rotar.recuperar(self.dir, 'superadmin', lambda: self.db, fallo, True)
        self.assertNotIn(clave, self.interna.read_text())
        self.assertNotIn('#acceso=', self.interna.read_text())

    def test_rechaza_clientes_y_tarjeta_desfasada(self):
        self.tarjetas.write_text(self.tarjetas.read_text().replace(self.claves['p01c'], self.clave))
        for usuario in ('v1', 'p00r', 'p16r', 'p01', 'admin', 'p01c'):
            with self.assertRaises(ValueError):
                rotar.recuperar(self.dir, usuario, lambda: self.db, self.cambiar)
        self.assertFalse((self.dir / '.rotacion.json').exists())
        self.assertEqual(self.db, self.antes)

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
        self.assertIn('AND habilitada AND dni IS NULL', sql)
        for tabla in ('feria_cuentas', 'sesiones'):
            borrar = sql.index(f"DELETE FROM piloto.{tabla} WHERE cuenta_id = :'modificada';")
            self.assertLess(sql.index('RETURNING id AS modificada'), borrar)
            self.assertLess(borrar, sql.index('COMMIT;'))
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
