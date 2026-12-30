"""Cuentas de feria en Chrome. Solo loopback, PGlite en memoria y una identidad de prueba."""
import json
import secrets
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright


# La clave de prueba queda en el proceso de ensayo. La API recibe credenciales firmadas
# y usa el verificador habitual. El emisor de prueba no tiene ningún endpoint HTTP.
SERVIDOR = """
import { createInterface } from 'node:readline';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { abrirBase } from '../server/db.mjs';
import { servidor } from './piloto.mjs';
import { armar } from './armar.mjs';
import { instalar, accesos } from './backend.mjs';
import { crearGoogle } from './google.mjs';

const clientId = '1234567890-prueba.apps.googleusercontent.com';
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...await exportJWK(publicKey), kid:'ensayo', use:'sig', alg:'RS256' };
const google = crearGoogle({ clientId, obtenerCertificados: async () => Response.json({keys:[jwk]}) });
const db = await abrirBase({memoria:true}), usuarios = accesos();
await instalar(db, usuarios);
const html = await armar('Real.jsx');
async function iniciar(proveedor) {
  const app = servidor(db, html, {google:proveedor});
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  return app.address().port;
}
const codigo = id => usuarios.find(u => u.id === id).clave;
console.log(JSON.stringify([await iniciar(google), await iniciar(crearGoogle({clientId:''})), codigo('p01c'), codigo('v1')]));
for await (const linea of createInterface({ input:process.stdin })) {
  const {nonce, email} = JSON.parse(linea);
  const jwt = await new SignJWT({nonce, email, email_verified:true})
    .setProtectedHeader({alg:'RS256', kid:'ensayo'}).setSubject('ensayo-' + email)
    .setIssuedAt().setExpirationTime('2m').setAudience(clientId)
    .setIssuer('https://accounts.google.com').sign(privateKey);
  console.log(jwt);
}
"""

SDK = """
window.google = {accounts:{id:{
  initialize(options) { this.options = options; },
  renderButton(node, params) {
    const {nonce, client_id, callback} = this.options;
    if (!nonce || !client_id.endsWith('-prueba.apps.googleusercontent.com')) throw Error('Cliente inválido');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Google de ensayo';
    button.style.width = params.width + 'px';
    button.onclick = async () => callback({credential:await window.identidad(nonce)});
    node.replaceChildren(button);
  }
}}};
"""


def probar(pw, servidor):
    puerto, sin_google, caja, anterior = json.loads(servidor.stdout.readline())
    url = f'http://127.0.0.1:{sin_google}/'
    correo = 'luna@example.test'
    password = secrets.token_urlsafe(18)
    errores = []
    externas = []

    def identidad(nonce):
        servidor.stdin.write(json.dumps(dict(nonce=nonce, email=correo)) + '\n')
        servidor.stdin.flush()
        return servidor.stdout.readline().strip()

    def interceptar(route):
        if route.request.url.startswith(url):
            return route.continue_()
        externas.append(route.request.url)
        if route.request.url == 'https://accounts.google.com/gsi/client' and disponible:
            return route.fulfill(content_type='application/javascript', body=SDK)
        route.abort()

    browser = pw.chromium.launch(channel='chrome')

    def nuevo_celular():
        pagina = browser.new_page(viewport=dict(width=320, height=740), is_mobile=True, has_touch=True)
        pagina.on('pageerror', lambda error: errores.append(str(error)))
        pagina.set_default_timeout(8000)
        pagina.expose_function('identidad', identidad)
        pagina.route('**/*', interceptar)
        return pagina

    def tocar(texto):
        p.get_by_role('button', name=texto, exact=True).click()

    def ver(texto):
        p.get_by_text(texto, exact=True).first.wait_for()
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'), texto

    def entrar_codigo(codigo):
        tocar('Puestos y accesos anteriores')
        p.locator('[name=clave]').fill(codigo)
        tocar('Ingresar')

    def formulario(email):
        p.locator('[name=email]').fill(email)
        p.locator('[name=password]').fill(password)

    def billetera():
        respuesta = p.request.get(url + 'api/feria')
        assert respuesta.ok
        return respuesta.json()

    disponible = False
    p = nuevo_celular()
    with p.expect_response(url + 'api/feria/google/iniciar') as inicio:
        p.goto(url)
    assert inicio.value.json() == {'clientId': None}
    tocar('Continuar sin cuenta')
    ver('Invitado')
    tocar('Crear una cuenta')
    formulario('sin-google@example.test')
    tocar('Crear mi cuenta')
    ver('Visitante')
    assert not billetera()['googleDisponible']
    assert not p.get_by_text('Vincular mi cuenta de Google').count()
    assert not externas, externas
    p.close()
    print('OK - sin ID funcionan invitado y correo, sin cargar recursos externos')

    url = f'http://127.0.0.1:{puerto}/'
    p = nuevo_celular()
    p.goto(url)
    ver('Reintentar con Google')
    tocar('Crear una cuenta')
    ver('Creá tu cuenta')
    assert p.locator('form input').count() == 2
    formulario(correo)
    tocar('Crear mi cuenta')
    ver('Vincular mi cuenta de Google')
    tocar('Salir')
    ver('Reintentar con Google')
    disponible = True
    tocar('Reintentar con Google')
    tocar('Google de ensayo')
    ver('Ya hay una cuenta con ese correo. Ingresá con tu método habitual.')
    formulario(correo)
    tocar('Ingresar')
    tocar('Vincular mi cuenta de Google')
    tocar('Google de ensayo')
    ver('Google vinculado. Podés entrar con Google o con tu contraseña.')
    tocar('Salir')
    tocar('Google de ensayo')
    ver('Google vinculado. Podés entrar con Google o con tu contraseña.')
    tocar('Salir')
    print('OK - registro, caída y reintento de Google, vinculación explícita e ingreso')

    correo = 'otra@example.test'
    tocar('Continuar sin cuenta')
    ver('Invitado')
    # La caja de otro dispositivo carga una compra. Se aprueba con las cookies del invitado.
    pos = pw.request.new_context(base_url=url)
    assert pos.post('api/ingresar', data=dict(clave=caja)).ok
    ed = billetera()['ed']
    assert p.request.post(url + 'api/feria', data=dict(ed=ed, i=0, kind='join', n=0)).ok
    turno = pos.get('api/feria').json()['queue'][0]['id']
    assert pos.post('api/feria', data=dict(ed=ed, i=0, kind='request', id=turno, price=2_400_000, n=0)).ok
    assert p.request.post(url + 'api/feria', data=dict(ed=ed, i=0, kind='approve', id=turno)).ok
    pos.dispose()
    p.reload()
    antes = billetera()
    assert antes['guest'] and antes['credit'] == 120_000 and len(antes['history']) == 1
    assert p.locator('.stampCount').text_content() == '2 sellos disponibles'
    tocar('Crear una cuenta')
    tocar('Google de ensayo')
    ver('Visitante')
    assert not p.locator('.guestSave').count()
    p.close()
    p = nuevo_celular()
    assert not p.context.cookies()
    p.goto(url)
    ver('Entrá a la feria')
    tocar('Google de ensayo')
    ver('Visitante')
    despues = billetera()
    assert despues['acceso'] == 'google' and not despues['guest']
    for campo in ('billetera', 'credit', 'history'):
        assert despues[campo] == antes[campo], campo
    assert p.locator('.stampCount').text_content() == '2 sellos disponibles'
    tocar('Salir')
    print('OK - convertir invitado con saldo y recuperar sus sellos y movimientos en otro celular')

    entrar_codigo(caja)
    ver('Sin visitantes en fila')
    tocar('Salir')
    entrar_codigo(anterior)
    tocar('Actualizar acceso')
    formulario('mora@example.test')
    p.locator('dialog').get_by_role('button', name='Actualizar acceso').click()
    ver('Vincular mi cuenta de Google')
    tocar('Salir')
    entrar_codigo(anterior)
    ver('La clave de acceso es incorrecta o está deshabilitada.')
    tocar('Volver')
    formulario('mora@example.test')
    tocar('Ingresar')
    ver('Vincular mi cuenta de Google')
    assert not errores, errores
    browser.close()
    print('OK - caja, migración voluntaria y desactivación del código anterior')


if __name__ == '__main__':
    proceso = subprocess.Popen(['node', '--input-type=module', '-e', SERVIDOR],
                               cwd=Path(__file__).resolve().parent, text=True,
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        with sync_playwright() as playwright:
            probar(playwright, proceso)
    finally:
        proceso.terminate()
        proceso.wait(timeout=10)
