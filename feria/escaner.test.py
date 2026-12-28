"""Prueba local con Chrome, Playwright, PGlite en memoria y una cámara de lienzo."""
import json
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright


SERVIDOR = """
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {QRCodeSVG} from 'qrcode.react';
import {abrirBase} from '../server/db.mjs';
import {servidor} from './piloto.mjs';
import {armar} from './armar.mjs';
import {instalar, accesos} from './backend.mjs';

const db = await abrirBase({memoria: true}), users = accesos();
await instalar(db, users);
const app = servidor(db, await armar('Real.jsx'));
app.listen(0, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + app.address().port + '/';
  const qr = value => renderToStaticMarkup(createElement(QRCodeSVG, {
    value, size: 360, marginSize: 4, xmlns: 'http://www.w3.org/2000/svg'
  }));
  console.log(JSON.stringify({
    url, caja: users.find(u => u.id === 'p02c').clave,
    externo: qr('https://otro.invalid/#p02'),
    privado: qr(url + '#acceso=' + 'x'.repeat(32)),
    puesto: qr(url + '#p02')
  }));
});
"""

# Se reemplaza solo la fuente de video. El lector recibe píxeles de un MediaStream real.
CAMARA = """
const lienzo = document.createElement('canvas');
lienzo.width = 640;
lienzo.height = 480;
const ctx = lienzo.getContext('2d');
window.camara = {
  pistas: [],
  llamadas: 0,
  async mostrar(svg) {
    const imagen = new Image();
    imagen.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await imagen.decode();
    this.imagen = imagen;
  }
};
setInterval(() => {
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 640, 480);
  if (camara.imagen) ctx.drawImage(camara.imagen, 140, 60);
}, 75);
navigator.mediaDevices.getUserMedia = async options => {
  camara.llamadas++;
  if (!options.video || options.audio) throw Error('Se esperaba solo video');
  if (camara.denegada) throw new DOMException('Permiso denegado', 'NotAllowedError');
  if (camara.esperar) await new Promise(resolve => { camara.conceder = resolve; });
  const stream = lienzo.captureStream(12);
  camara.pistas.push(stream.getVideoTracks()[0]);
  return stream;
};
"""


def probar(browser, datos):
    url = datos['url']
    pagina = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    pagina.set_default_timeout(10000)
    pagina.add_init_script(CAMARA)
    errores = []
    pagina.on('pageerror', lambda error: errores.append(str(error)))
    pagina.route('**/*', lambda ruta: ruta.continue_() if ruta.request.url.startswith(url) else ruta.abort())

    def boton(texto):
        return pagina.get_by_role('button', name=texto, exact=True)

    def abrir(accion='Estoy en un puesto'):
        pagina.evaluate('camara.imagen = null')
        boton(accion).click()
        pagina.locator('video').wait_for()
        pagina.get_by_text('Centrá el QR del cartel dentro del recuadro.', exact=True).wait_for()
        assert pagina.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def detenida():
        pagina.locator('video').wait_for(state='hidden')
        assert pagina.evaluate("camara.pistas.length && camara.pistas.every(p => p.readyState === 'ended')")

    pagina.goto(url)
    boton('Continuar sin cuenta').click()
    boton('Estoy en un puesto').wait_for()
    sesion = pagina.context.cookies()
    assert sesion and pagina.evaluate('camara.llamadas') == 0

    # Ni siquiera una autorización tardía debe dejar la cámara en uso.
    pagina.evaluate('camara.esperar = true')
    boton('Estoy en un puesto').click()
    pagina.get_by_text('Esperando permiso para usar la cámara…', exact=True).wait_for()
    boton('Cerrar').click()
    pagina.evaluate('camara.esperar = false; camara.conceder()')
    detenida()

    pagina.evaluate('camara.denegada = true')
    boton('Estoy en un puesto').click()
    boton('Volver a intentar').wait_for()
    boton('Elegir puesto manualmente').click()
    pagina.get_by_label('Puesto', exact=True).wait_for()
    boton('Cerrar').click()
    boton('Estoy en un puesto').click()
    boton('Volver a intentar').wait_for()
    pagina.evaluate('camara.denegada = false')
    abrir('Volver a intentar')
    pagina.evaluate("""() => {
      Object.defineProperty(document, 'hidden', {value: true, configurable: true});
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    }""")
    boton('Volver a intentar').wait_for()
    detenida()
    boton('Cerrar').click()

    for tipo in ('externo', 'privado'):
        abrir()
        pagina.evaluate('svg => camara.mostrar(svg)', datos[tipo])
        pagina.get_by_text('Ese QR no es de un puesto de esta feria.', exact=True).wait_for()
        assert pagina.url == url
        if tipo == 'externo':
            boton('Cerrar').click()
            detenida()

    # Un código válido se puede leer sin reabrir después del aviso.
    pagina.evaluate('svg => camara.mostrar(svg)', datos['puesto'])
    pagina.get_by_role('heading', name='Tu compra', exact=True).wait_for()
    pagina.get_by_role('heading', name='Nudo Sur', exact=True).wait_for()
    detenida()
    assert pagina.context.cookies() == sesion
    assert pagina.request.get(url + 'api/feria').json()['queue'] == []
    caja = browser.new_page()
    caja.goto(url + '#acceso=' + datos['caja'])
    caja.get_by_text('Sin visitantes en fila').wait_for()
    boton('Enviar a caja').click()
    caja.get_by_text('Nuevo turno #1', exact=True).wait_for()
    llamadas = pagina.evaluate('camara.llamadas')
    boton('Volver a mi turno #1').click()
    assert pagina.evaluate('camara.llamadas') == llamadas
    assert not errores, errores
    print('OK - cámara simulada, permiso, cierre, selección manual, filtros QR, billetera y turno en caja')


if __name__ == '__main__':
    servidor = subprocess.Popen(['node', '--input-type=module', '-e', SERVIDOR],
                                cwd=Path(__file__).resolve().parent, text=True, stdout=subprocess.PIPE)
    try:
        datos = json.loads(servidor.stdout.readline())
        with sync_playwright() as pw:
            navegador = pw.chromium.launch(channel='chrome', args=['--use-fake-device-for-media-stream'])
            probar(navegador, datos)
            navegador.close()
    finally:
        servidor.terminate()
        servidor.wait()
