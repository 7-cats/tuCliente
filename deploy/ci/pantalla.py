"""Comprobar el JavaScript real servido por Nginx sin crear cuentas ni turnos."""
import os
import sys
from playwright.sync_api import sync_playwright

publica = sys.argv[1:] == ["--publica"]
if publica:
    url = "https://tucliente.sevencats.com.ar/"
    args = []
else:
    url = f"http://feria.test:{int(os.environ['FERIA_PORT'])}/"
    args = ["--host-resolver-rules=MAP feria.test 127.0.0.1", "--no-proxy-server"]

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", args=args)
    for ancho in (390, 1360):
        page = browser.new_page(viewport={"width": ancho, "height": 844})
        errores = []
        page.on("pageerror", lambda error: errores.append(str(error)))
        try:
            respuesta = page.goto(url, wait_until="domcontentloaded")
            assert respuesta.status == 200
            page.get_by_role("heading", name="Entrá a la feria", exact=True).wait_for(timeout=15000)
            for texto in ("Continuar sin cuenta", "Ingresar"):
                assert page.get_by_role("button", name=texto, exact=True).is_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            assert not errores
            print(f"Portada verificada en Chrome a {ancho}px")
        finally:
            for error in errores:
                print("Error de JavaScript:", error[:200], file=sys.stderr)
            page.close()
    browser.close()
