import unittest
from unittest.mock import Mock

from revisar import autorizado, FLUJO, REPO


class Permisos(unittest.TestCase):
    sha = "a" * 40

    def setUp(self):
        self.run = dict(id=13, path=FLUJO, head_branch="main", head_sha=self.sha, event="push",
                        head_repository={"full_name": REPO}, status="in_progress")
        self.check = dict(name="verificar", status="completed", conclusion="success", head_sha=self.sha)
        self.publish = dict(name="publicar", status="in_progress", conclusion=None, head_sha=self.sha)

    def evaluar(self):
        api = Mock(side_effect=[{"workflow_runs": [self.run]}, {"jobs": [self.check, self.publish]}])
        return autorizado(self.sha, api)

    def test_push_y_manual_con_aprobacion(self):
        self.assertEqual(self.evaluar(), 13)
        self.run["event"] = "workflow_dispatch"
        self.assertEqual(self.evaluar(), 13)

    def test_no_acepta_otro_origen_o_revision(self):
        for campo, valor in (("path", "otro.yml"), ("head_branch", "feature"), ("event", "pull_request"),
                             ("head_sha", "b" * 40), ("head_repository", {"full_name": "fork/tuCliente"}),
                             ("status", "completed")):
            previo = self.run[campo]
            self.run[campo] = valor
            self.assertIsNone(self.evaluar())
            self.run[campo] = previo

    def test_sin_verificacion_exitosa(self):
        for estado in (None, "cancelled", "failure", "skipped"):
            self.check["conclusion"] = estado
            self.assertIsNone(self.evaluar())

    def test_esperando_aprobacion_o_ya_finalizado(self):
        for estado in ("waiting", "queued", "completed"):
            self.publish["status"] = estado
            self.assertIsNone(self.evaluar())

    def test_validar_no_publica(self):
        self.run["event"] = "workflow_dispatch"
        self.publish["name"] = "validar"
        self.assertIsNone(self.evaluar())

    def test_trabajo_de_otro_commit(self):
        self.check["head_sha"] = "b" * 40
        self.assertIsNone(self.evaluar())

    def test_sha_invalido(self):
        self.assertIsNone(autorizado("main", None))
