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
const app = servidor(db, await armar('Real.jsx'), {google});
await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
const codigo = id => usuarios.find(u => u.id === id).clave;
console.log(JSON.stringify([app.address().port, codigo('p01c'), codigo('v1')]));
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
    puerto, caja, anterior = json.loads(servidor.stdout.readline())
    url = f'http://127.0.0.1:{puerto}/'
    correo = 'luna@example.test'
    password = secrets.token_urlsafe(18)
    errores = []

    def identidad(nonce):
        servidor.stdin.write(json.dumps(dict(nonce=nonce, email=correo)) + '\n')
        servidor.stdin.flush()
        return servidor.stdout.readline().strip()

    def interceptar(route):
        if route.request.url.startswith(url):
            return route.continue_()
        if route.request.url == 'https://accounts.google.com/gsi/client' and disponible:
            return route.fulfill(content_type='application/javascript', body=SDK)
        route.abort()

    browser = pw.chromium.launch(channel='chrome')
    p = browser.new_page(viewport=dict(width=320, height=740), is_mobile=True, has_touch=True)
    p.on('pageerror', lambda error: errores.append(str(error)))
    p.set_default_timeout(8000)
    p.expose_function('identidad', identidad)
    p.route('**/*', interceptar)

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

    disponible = False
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
    tocar('Crear una cuenta')
    tocar('Google de ensayo')
    ver('Visitante')
    assert not p.locator('.guestSave').count()
    tocar('Salir')
    ver('Entrá a la feria')
    tocar('Google de ensayo')
    ver('Visitante')
    tocar('Salir')
    print('OK - guardar una billetera de invitado y volver a entrar solo con Google')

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
