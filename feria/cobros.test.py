"""Cobranza de una membresía en Chrome, con cuentas de ensayo y PGlite en memoria."""
import csv
import json
import os
import subprocess
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


SERVIDOR = """
import { abrirBase } from '../server/db.mjs';
import { servidor } from './piloto.mjs';
import { instalar, accesos } from './backend.mjs';
import { armar } from './armar.mjs';

const reloj = () => new Date('2026-12-02T12:00:00-03:00');
const db = await abrirBase({url:'', memoria:true}), usuarios = accesos();
await instalar(db, usuarios, reloj());
const app = servidor(db, await armar('Real.jsx'), {reloj, google:null});
const equipo = ['superadmin','p01r','p02r','p01c','organizacion'];
const claves = Object.fromEntries(equipo.map(id=>[id,usuarios.find(u=>u.id===id).clave]));
app.listen(0, '127.0.0.1', () => console.log(JSON.stringify([app.address().port, claves])));
"""


def boton(p, texto):
    return p.get_by_role('button', name=texto, exact=True)


def revisar_ancho(p):
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert p.locator('.billing, .bill-dialog').evaluate_all(
        'xs => xs.every(el => el.scrollWidth <= el.clientWidth)')


def saldo(p, importe, estado):
    expect(p.locator('.bill-amount')).to_have_text(importe)
    expect(p.locator('.bill-balance .bill-badge')).to_have_text(estado)
    revisar_ancho(p)


def captura(p, nombre, zona):
    carpeta = os.environ.get('FERIA_VISTAS_COBROS')
    if carpeta:
        assert not p.locator('dialog[open]').count()
        p.evaluate('document.fonts.ready')
        p.locator(zona).screenshot(path=Path(carpeta) / (nombre + '.png'))


def probar(pw, servidor):
    puerto, claves = json.loads(servidor.stdout.readline())
    url = f'http://127.0.0.1:{puerto}/'
    cobros = url + 'api/feria/cobros'
    errores = []
    browser = pw.chromium.launch(channel='chrome')

    def entrar(usuario, ancho=320):
        # Cada página tiene su propio contexto de Chrome y su propia cookie de sesión.
        p = browser.new_page(viewport=dict(width=ancho, height=844),
                             is_mobile=ancho <= 480, has_touch=ancho <= 480)
        p.set_default_timeout(10000)
        p.on('pageerror', lambda error: errores.append(str(error)))
        p.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
        assert p.request.post(url + 'api/ingresar', data=dict(clave=claves[usuario])).ok
        p.goto(url)
        boton(p, 'Salir').wait_for()
        return p

    def guardar(p, texto):
        dialogo = p.get_by_role('dialog')
        revisar_ancho(p)
        with p.expect_response(lambda r: r.url == cobros and r.request.method == 'POST') as respuesta:
            boton(dialogo, texto).click()
        assert respuesta.value.ok, (texto, respuesta.value.status)
        dialogo.wait_for(state='hidden')
        return next(r for r in respuesta.value.json()['rows'] if r['i'] == 0)

    def membresia(p):
        boton(p, 'Administración').click()
        boton(p, 'Mi membresía').click()
        p.get_by_role('heading', name='Mi membresía', exact=True).wait_for()
        for accion in ('Activar cobranza', 'Registrar transferencia', 'Exportar CSV'):
            assert not boton(p, accion).count()

    red = entrar('superadmin', 1360)
    boton(red, 'Cobros').click()
    boton(red, 'Ver cuenta de Tierra Roja').click()
    boton(red, 'Activar cobranza').wait_for()
    captura(red, 'red', '.billing')
    boton(red, 'Empezar el próximo mes').click()
    futuro = guardar(red, 'Confirmar inicio')
    assert futuro['start'] == '2027-01-01' and not futuro['orders']
    boton(red, 'Cancelar inicio').click()
    assert not guardar(red, 'Confirmar cancelación')['start']
    boton(red, 'Activar cobranza').click()
    alta = guardar(red, 'Confirmar activación')
    assert alta['enabled'] and alta['suspended']
    referencia = alta['orders'][0]['ref']
    saldo(red, '$10.000', 'Pendiente')

    local = entrar('p01r', 390)
    membresia(local)
    saldo(local, '$10.000', 'Pendiente')
    boton(local, 'Reclamar una diferencia').click()
    local.locator('[name=note]').fill('¿Se cobra el mes completo?')
    assert guardar(local, 'Enviar reclamo')['orders'][0]['claim']
    boton(red, 'Actualizar cobros').click()
    expect(red.locator('.bill-detail')).to_contain_text('¿Se cobra el mes completo?')
    boton(red, 'Responder reclamo').click()
    red.locator('[name=note]').fill('La primera cuota cubre el mes completo.')
    assert not guardar(red, 'Enviar respuesta')['orders'][0]['claim']
    boton(local, 'Actualizar cobros').click()
    expect(local.locator('.billing')).to_contain_text('La primera cuota cubre el mes completo.')
    saldo(local, '$10.000', 'Pendiente')
    boton(local, 'Informar pago').click()
    local.locator('[name=note]').fill('AVISO-PRUEBA')
    aviso = guardar(local, 'Enviar aviso')['orders'][0]
    assert aviso['reported'] and aviso['paid'] == 0 and aviso['ref'] == referencia
    saldo(local, '$10.000', 'En revisión')
    assert not boton(local, 'Informar pago').count()
    boton(red, 'Actualizar cobros').click()
    saldo(red, '$10.000', 'En revisión')
    expect(red.locator('.bill-detail')).to_contain_text('AVISO-PRUEBA')
    print('OK - activación y aviso del responsable, sin acreditar dinero')

    def transferir(identificador, importe, archivo=False):
        boton(red, 'Registrar transferencia').click()
        if archivo:
            red.get_by_text('Completar desde un CSV de ensayo').click()
            contenido = 'referencia;operacion;importe;fecha\n' + f'{referencia};{identificador};{importe};2026-12-02\n'
            red.get_by_label('Extracto de ensayo', exact=True).set_input_files({
                'name': 'prueba.csv', 'mimeType': 'text/csv', 'buffer': contenido.encode()
            })
            expect(red.locator('[name=id]')).to_have_value(identificador)
            expect(red.locator('[name=verified]')).not_to_be_checked()
        else:
            red.locator('[name=id]').fill(identificador)
            red.locator('[name=amount]').fill(importe)
        expect(red.locator('[name=date]')).to_have_value('2026-12-02')
        red.locator('[name=verified]').check()
        return guardar(red, 'Guardar transferencia')

    parcial = transferir('ENSAYO-001', '4000,00', archivo=True)
    assert parcial['suspended'] and parcial['orders'][0]['paid'] == 400_000
    saldo(red, '$6.000', 'Pago parcial')
    boton(local, 'Actualizar cobros').click()
    saldo(local, '$6.000', 'Pago parcial')
    assert not boton(local, 'Ver constancia').count()
    captura(local, 'comercio-parcial', '.bill-balance')
    captura(local, 'mi-membresia', '.billing')
    captura(red, 'cobros-superadmin', '.billing')
    with red.expect_download() as descarga:
        boton(red, 'Exportar CSV').click()
    with descarga.value.path().open(encoding='utf-8-sig', newline='') as archivo:
        filas = list(csv.DictReader(archivo, delimiter=';'))
    assert len(filas) == 15
    fila = next(f for f in filas if f['Referencia'] == referencia)
    assert fila['Comercio'] == 'Tierra Roja' and fila['Período'] == '2026-12'
    assert fila['Aplicado ARS'] == '4000,00' and fila['Pendiente ARS'] == '6000,00'
    print('OK - pago parcial, saldo en ambos paneles y CSV de la red')

    final = transferir('ENSAYO-002', '6000')
    assert not final['suspended'] and final['orders'][0]['paid'] == 1_000_000
    saldo(red, '$0', 'Al día')
    boton(local, 'Actualizar cobros').click()
    saldo(local, '$0', 'Al día')
    expect(local.locator('.billing')).not_to_contain_text('ENSAYO-')
    captura(local, 'comercio-al-dia', '.bill-balance')
    expect(local.locator('.billing')).to_contain_text('Estimación hasta el cierre')
    boton(local, 'Ver constancia').click()
    expect(local.locator('.bill-receipt')).to_contain_text(referencia)
    revisar_ancho(local)
    with local.expect_download() as descarga:
        boton(local, 'Descargar constancia').click()
    constancia = descarga.value.path().read_text(encoding='utf-8-sig')
    for texto in ('Tierra Roja', referencia, 'Pagos aplicados $10.000', 'Pendiente $0'):
        assert texto in constancia
    assert 'ENSAYO-' not in constancia and 'AVISO-PRUEBA' not in constancia
    print('OK - segunda transferencia, habilitación y constancia del comercio')

    otro = entrar('p02r')
    membresia(otro)
    expect(otro.locator('.billing')).to_contain_text('Nudo Sur')
    expect(otro.locator('.billing')).not_to_contain_text(referencia)
    assert not boton(otro, 'Ver constancia').count()
    revisar_ancho(otro)
    for usuario in ('p01c', 'organizacion'):
        p = entrar(usuario)
        assert p.request.get(cobros).status == 403
        assert not boton(p, 'Cobros').count() and not boton(p, 'Mi membresía').count()
        assert not p.locator('.billing').count()
        revisar_ancho(p)
        p.close()
    assert not errores, errores
    browser.close()
    print('OK - cuentas separadas y cobranzas fuera de Caja y Organización')


if __name__ == '__main__':
    proceso = subprocess.Popen(['node', '--input-type=module', '-e', SERVIDOR],
                               cwd=Path(__file__).resolve().parent, text=True, stdout=subprocess.PIPE)
    try:
        with sync_playwright() as playwright:
            probar(playwright, proceso)
    finally:
        proceso.terminate()
        proceso.wait(timeout=10)
