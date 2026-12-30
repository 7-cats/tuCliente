from email.message import Message
import json
import unittest
from unittest.mock import patch

from google_feria import cliente, comprobar


class GoogleFeria(unittest.TestCase):
    dominio = "feria.test"
    ejemplo = "1234567890-prueba.apps.googleusercontent.com"
    entrada = "FERIA_GOOGLE_CLIENT_ID="
    cookie = "tc_feria_google=ensayo; Path=/; HttpOnly; Secure; SameSite=Strict"

    def test_configuracion_opcional(self):
        self.assertIsNone(cliente(["FERIA_DOMAIN=feria.test"]))
        self.assertIsNone(cliente([self.entrada, "# " + self.entrada + "comentario"]))
        self.assertEqual(cliente([self.entrada + self.ejemplo + "\n"]), self.ejemplo)

    def test_rechaza_errores_sin_imprimir_el_valor(self):
        for valor in ("dato-privado", "${OTRA_VARIABLE}", "http://feria.test", self.ejemplo + ".test"):
            with self.subTest(valor=valor), self.assertRaises(SystemExit) as error:
                cliente([self.entrada + valor])
            self.assertNotIn(valor, str(error.exception))
        with self.assertRaises(SystemExit):
            cliente([self.entrada, self.entrada + self.ejemplo])

    @patch("google_feria.HTTPSConnection")
    def test_api_con_y_sin_google(self, conexion):
        solicitud = conexion.return_value
        respuesta = solicitud.getresponse.return_value
        respuesta.status = 200
        respuesta.headers = Message()
        respuesta.read.return_value = b'{"clientId":null}'
        comprobar(self.dominio, None)
        solicitud.request.assert_called_once_with(
            "POST", "/api/feria/google/iniciar", b'{"modo":"entrar"}',
            {"Origin": "https://" + self.dominio, "Content-Type": "application/json"})
        with self.assertRaises(SystemExit):
            comprobar(self.dominio, self.ejemplo)
        respuesta.read.return_value = json.dumps({"clientId": self.ejemplo, "nonce": "ensayo"}).encode()
        with self.assertRaises(SystemExit):
            comprobar(self.dominio, None)
        for atributo in ("Secure", "HttpOnly", "SameSite=Strict", "Path=/"):
            respuesta.headers = Message()
            respuesta.headers.add_header("Set-Cookie", self.cookie.replace("; " + atributo, ""))
            with self.subTest(atributo=atributo), self.assertRaises(SystemExit):
                comprobar(self.dominio, self.ejemplo)
        respuesta.headers = Message()
        respuesta.headers.add_header("Set-Cookie", self.cookie)
        comprobar(self.dominio, self.ejemplo)
        respuesta.read.return_value = b'{"clientId":null}'
        with self.assertRaises(SystemExit):
            comprobar(self.dominio, None)
        respuesta.status = 302
        with self.assertRaisesRegex(SystemExit, "HTTP 302"):
            comprobar(self.dominio, None)
