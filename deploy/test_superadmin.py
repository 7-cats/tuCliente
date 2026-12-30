import json
import secrets
import tempfile
import unittest
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch

import provisionar_superadmin as acceso
import rotar


class AccesoInterno(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name) / 'config'
        self.dir.mkdir(mode=0o700)
        self.archivo = self.dir / 'staff_hashes'
        self.tarjeta = self.dir / 'Superadmin.html'
        self.otras = self.dir / 'Accesos.html'
        self.otras.write_text('tarjetas anteriores')
        self.antes = {f'p{i:02}{rol}': secrets.token_hex(32) for i in range(1, 16) for rol in ('c', 'r')}
        self.antes['organizacion'] = secrets.token_hex(32)
        self.archivo.write_text(json.dumps(self.antes))
        self.archivo.chmod(0o444)
        self.db = self.antes.copy()
        self.intentos = 0

    def alta(self, nueva):
        self.intentos += 1
        self.db['superadmin'] = nueva

    def ejecutar(self, reanudar=False, alta=None):
        acceso.provisionar(self.dir, 'feria.test', lambda: self.db.copy(), alta or self.alta, reanudar)

    def test_solo_agrega_superadmin_sin_reemplazar_las_tarjetas(self):
        inode = self.archivo.stat().st_ino
        self.ejecutar()
        self.assertEqual(self.archivo.stat().st_ino, inode)
        self.assertEqual(self.archivo.stat().st_mode & 0o777, 0o444)
        self.assertEqual(self.tarjeta.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.otras.read_text(), 'tarjetas anteriores')
        clave = self.tarjeta.read_text().split('<code>')[1].split('</code>')[0]
        self.assertTrue(f'https://feria.test/#acceso={clave}' in self.tarjeta.read_text())
        esperado = dict(self.antes, superadmin=sha256(clave.encode()).hexdigest())
        self.assertTrue(self.db == json.loads(self.archivo.read_bytes()) == esperado)
        with self.assertRaises(ValueError):
            self.ejecutar()
        self.assertEqual(self.intentos, 1)

    def test_commit_incierto_se_reanuda_sin_duplicar_alta(self):
        def alta_incierta(nueva):
            self.alta(nueva)
            raise TimeoutError()
        with self.assertRaises(TimeoutError):
            self.ejecutar(alta=alta_incierta)
        with self.assertRaises(ValueError):
            self.ejecutar()
        with self.assertRaises(ValueError):
            rotar.rotar(self.dir, '01', lambda: self.db.copy(), None, reanudar=True)
        self.ejecutar(reanudar=True)
        self.assertEqual(self.intentos, 1)
        self.assertFalse((self.dir / '.rotacion.json').exists())
        self.assertTrue(self.db == json.loads(self.archivo.read_bytes()))

    def test_se_puede_reintentar_antes_del_commit_y_despues_de_guardar_hashes(self):
        def fallo(_):
            raise TimeoutError()
        with self.assertRaises(TimeoutError):
            self.ejecutar(alta=fallo)
        self.assertTrue(self.db == self.antes)
        with patch.object(rotar, 'guardar', side_effect=OSError):
            with self.assertRaises(OSError):
                self.ejecutar(reanudar=True)
        self.assertTrue(self.db == json.loads(self.archivo.read_bytes()))
        self.assertFalse(self.tarjeta.exists())
        self.ejecutar(reanudar=True)
        self.assertTrue(self.tarjeta.exists())
        self.assertEqual(self.intentos, 1)

    def test_rechaza_tarjeta_previa_enlace_trampa_desfase_y_rotacion_pendiente(self):
        self.tarjeta.symlink_to(self.otras)
        with self.assertRaises(ValueError):
            self.ejecutar()
        self.tarjeta.unlink()
        self.db['p01r'] = secrets.token_hex(32)
        with self.assertRaises(ValueError):
            self.ejecutar()
        self.db = self.antes.copy()
        (self.dir / '.rotacion.json').write_text('{"puesto":"01"}')
        with self.assertRaises(ValueError):
            self.ejecutar(reanudar=True)
        with self.assertRaises(ValueError):
            acceso.provisionar(self.dir, 'feria.test/otro', None, None)
        self.assertEqual(self.intentos, 0)

    def test_sql_solo_inserta_cuenta_interna(self):
        def ejecutar(sql, args):
            self.assertIn("VALUES ('superadmin','Seven Cats',:'nueva',true)", sql)
            self.assertNotIn("UPDATE", sql)
            self.assertNotIn(args['nueva'], sql)
            return 'superadmin'
        acceso.insertar(secrets.token_hex(32), ejecutar)

    def test_solo_admite_version_activa_con_altas_y_secreto_montado_en_lectura(self):
        sha = 'a' * 40
        (self.dir.parent / 'actual').write_text(sha)
        archivos = self.dir.parent / 'releases' / sha / 'deploy'
        config = ['FERIA_DOMAIN=feria.test']
        def ejecutar(*args):
            if args[0] == 'exec':
                return 'feria.test'
            if 'Image' in args[2]:
                return 'tucliente-feria-api:' + sha
            return json.dumps([dict(Destination='/run/secrets/staff_hashes', RW=False, Source=str(self.archivo))])
        with self.assertRaises(ValueError):
            acceso.validar_version(self.dir, config, ejecutar)
        archivos.mkdir(parents=True)
        (archivos / 'provisionar_superadmin.py').touch()
        self.assertEqual(acceso.validar_version(self.dir, config, ejecutar), 'feria.test')
        with self.assertRaises(ValueError):
            acceso.validar_version(self.dir, config, lambda *args: 'otra-version')
        with self.assertRaises(ValueError):
            acceso.validar_version(self.dir, ['FERIA_DOMAIN=otra.test'], ejecutar)
