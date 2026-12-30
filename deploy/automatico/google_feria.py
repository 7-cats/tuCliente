"""Validar el ID de Google y, a pedido, comprobar el inicio HTTPS sin abrir sesión."""
from http.client import HTTPSConnection, HTTPException
from http.cookies import CookieError, SimpleCookie
import json
import re
import sys


def cliente(lineas):
    # Formato literal de feria.env, sin ejecutar ni interpolar valores del archivo.
    entradas = [linea.rstrip("\r\n") for linea in lineas
                if re.match(r"\s*(?:export\s+)?FERIA_GOOGLE_CLIENT_ID\b", linea)]
    if not entradas or entradas == ["FERIA_GOOGLE_CLIENT_ID="]:
        return None
    if len(entradas) == 1:
        match = re.fullmatch(
            r"FERIA_GOOGLE_CLIENT_ID=([0-9]{1,32}-[a-zA-Z0-9_-]{1,128}\.apps\.googleusercontent\.com)",
            entradas[0],
        )
        if match:
            return match[1]
    raise SystemExit("Revisá FERIA_GOOGLE_CLIENT_ID en feria.env. Usá una sola línea con el ID "
                     "web público sin comillas, o dejala vacía para desactivar Google.")


def comprobar(dominio, esperado):
    conexion = HTTPSConnection(dominio, timeout=10)
    try:
        conexion.request("POST", "/api/feria/google/iniciar", b'{"modo":"entrar"}',
                         {"Origin": "https://" + dominio, "Content-Type": "application/json"})
        respuesta = conexion.getresponse()
        if respuesta.status != 200:
            raise SystemExit(f"Inicio de Google respondió HTTP {respuesta.status}. Revisá el proxy y la API.")
        datos = json.loads(respuesta.read(8192))
        cookies = SimpleCookie()
        for cabecera in respuesta.headers.get_all("Set-Cookie", []):
            if cabecera.startswith("tc_feria_google="):
                cookies.load(cabecera)
    except (OSError, HTTPException, ValueError, CookieError):
        raise SystemExit("No pudimos comprobar el inicio de Google por HTTPS.") from None
    finally:
        conexion.close()
    if not isinstance(datos, dict) or "clientId" not in datos or datos["clientId"] != esperado:
        raise SystemExit("El ID de la API pública difiere de feria.env. Revisá el dominio y recreá la API.")
    cookie = cookies.get("tc_feria_google")
    if esperado is None:
        if cookie or "nonce" in datos:
            raise SystemExit("Google está desactivado pero se recibió un intento de acceso.")
        return
    if not (isinstance(datos.get("nonce"), str) and datos["nonce"]
            and cookie and cookie.value and cookie["secure"] and cookie["httponly"]
            and cookie["samesite"].lower() == "strict" and cookie["path"] == "/"):
        raise SystemExit("Falta el intento de acceso o su cookie segura. Revisá la API y el proxy HTTPS.")


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as archivo:
        configurado = cliente(archivo)
    if len(sys.argv) > 2:
        comprobar(sys.argv[2], configurado)
        print("Google activo en la API. Probá el ingreso real en el navegador." if configurado else
              "Google desactivado en la API. Siguen disponibles invitado y correo.")
    else:
        print("Formato del ID de Google válido." if configurado else "Google desactivado en feria.env.")
