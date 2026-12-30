"""Recorrido local con cuentas separadas y base efímera. Desde el repo, python feria/ensayo.py."""
import csv, json, os, secrets, subprocess as sp
from tempfile import TemporaryDirectory
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
entry = """
import {abrirBase} from '../server/db.mjs';
import {servidor} from './piloto.mjs';
import {armar} from './armar.mjs';
import {instalar,accesos} from './backend.mjs';
const db=await abrirBase({memoria:true}),users=accesos();
await instalar(db,users);
const app=servidor(db,await armar('Real.jsx'));
app.listen(0,'127.0.0.1',()=>console.log(JSON.stringify([app.address().port,Object.fromEntries(users.map(u=>[u.id,u.clave]))])));
"""
server = sp.Popen(['node','--input-type=module','-e',entry],cwd=root,stdout=sp.PIPE,text=True)
try:
    port, keys = json.loads(server.stdout.readline())
    url = 'http://127.0.0.1:%s/' % port
    with TemporaryDirectory(prefix='tucliente-invitado-') as perfil, sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome')
        errors = []
        def page(user=None,w=390):
            p=browser.new_context(viewport=dict(width=w,height=844),is_mobile=True,has_touch=True).new_page()
            p.set_default_timeout(8500)
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.goto(url+('#acceso='+keys[user] if user else ''))
            if user:
                see(p,'Salir')
                assert p.url==url
            return p
        def click(p,label):
            p.get_by_role('button',name=label,exact=True).first.click()
        def see(p,text):
            p.get_by_text(text,exact=True).first.wait_for()
        def shot(p,file):
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'),file
            if os.getenv('FERIA_PREVIEW'):
                p.evaluate('document.fonts.ready')
                p.screenshot(path=os.path.join(os.environ['FERIA_PREVIEW'],'piloto-'+file+'.png'),
                             full_page=not p.locator('dialog[open]').count())
        def pair(n,cliente,comercio):
            for quien, p in [('cliente',cliente), ('comercio',comercio)]:
                assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), (n,quien)
                if os.getenv('FERIA_VISTAS'):
                    out=Path(os.environ['FERIA_VISTAS'])
                    out.mkdir(parents=True,exist_ok=True)
                    p.mouse.move(0,0)
                    if p.locator('input:focus').count():
                        p.locator('input:focus').first.blur()
                    p.evaluate('document.fonts.ready')
                    p.screenshot(path=str(out/f'{n:02d}-{quien}.png'))
        def activar(p):
            # Contar las notas sin reemplazar el contexto de audio ni simular el timbre.
            p.evaluate("""() => {
              window.notas = 0;
              const crear = AudioContext.prototype.createOscillator;
              AudioContext.prototype.createOscillator = function(...args) {
                window.notas++;
                return crear.apply(this,args);
              };
            }""")
            click(p,'Activar sonido')
            see(p,'Sonido activo')
            assert p.evaluate('window.notas')==2
        def invitado():
            ctx=pw.chromium.launch_persistent_context(perfil,channel='chrome',
                                                      viewport=dict(width=390,height=844),is_mobile=True,has_touch=True)
            p=ctx.pages[0]
            p.set_default_timeout(8500)
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.goto(url)
            return p
        v=invitado()
        see(v,'Entrá a la feria')
        shot(v,'ingreso')
        r1=page('p01r')
        see(r1,'Sin visitantes en fila')
        activar(r1)
        v.goto(url+'#p01')
        see(v,'Invitado')
        see(v,'Enviar a caja')
        see(v,'Tu primer sello')
        assert not v.get_by_role('button',name='Agregar sello').count()
        v.reload()
        see(v,'Enviar a caja')
        assert v.url==url+'#p01'
        with r1.expect_response(lambda r:r.url==url+'api/feria'):
            pass
        see(r1,'Sin visitantes en fila')
        assert r1.evaluate('window.notas')==2
        pair(1,v,r1)
        click(v,'Enviar a caja')
        see(v,'#1')
        assert not v.locator('input[name=dni]').count()
        assert v.url==url
        see(r1,'Nuevo turno #1')
        see(r1,'Compra sin canje')
        pair(2,v,r1)
        assert r1.evaluate('window.notas')==4
        v.reload()
        see(v,'#1')
        shot(v,'turno-invitado')
        c=page('p01c',360)
        c.locator('[inputmode=decimal]').fill('28.000')
        assert not c.locator('.turn input[type=checkbox]').count()
        see(c,'+$1.400')
        shot(c,'caja')
        assert not c.get_by_text('Editar beneficio').count()
        click(c,'Pedir confirmación')
        see(v,'Confirmar compra')
        see(r1,'Esperando confirmación del visitante')
        assert r1.evaluate('window.notas')==4
        pair(3,v,r1)
        click(v,'Confirmar compra')
        see(v,'$400 de $500')
        c.get_by_text('Confirmado.',exact=False).wait_for()
        r1.get_by_text('Confirmado.',exact=False).wait_for()
        pair(4,v,r1)
        assert r1.evaluate('window.notas')==4
        click(r1,'Sonido activo')
        see(r1,'Activar sonido')
        # Cerrar el proceso y volver a abrir el perfil, sin inyectar cookies.
        v.context.close()
        v=invitado()
        see(v,'$400 de $500')
        shot(v,'billetera')
        r=page('p02r')
        see(r,'Sin visitantes en fila')
        assert not r.get_by_text('Editar beneficio').count()
        assert not r.locator('.membership').count()
        activar(r)
        click(r,'Ver QR')
        link=r.locator('dialog a').get_attribute('href')
        assert link==url+'#p02'
        click(r,'Cerrar')
        v.goto(link)
        see(v,'Enviar a caja')
        assert v.get_by_label('Sellos elegidos').inner_text()=='0'
        click(v,'Agregar sello')
        see(v,'−$500')
        click(v,'Agregar sello')
        assert v.get_by_role('button',name='Agregar sello').is_disabled()
        see(v,'−$1.000')
        click(v,'Quitar sello')
        pair(5,v,r)
        click(v,'Enviar a caja')
        see(v,'#2')
        see(r,'Nuevo turno #2')
        see(r,'Usa 1 sello')
        assert not r.get_by_role('button',name='Agregar sello').count()
        assert not r.get_by_role('button',name='Quitar sello').count()
        r.locator('[inputmode=decimal]').fill('1.000')
        assert not r.locator('.turn input[type=checkbox]').count()
        see(r,'+$25')
        click(r,'Administración')
        see(r,'Reporte mensual')
        r.locator('.returnToLine').wait_for()
        assert not r.locator('.dailyDesk').is_visible()
        click(r,'Caja')
        assert r.locator('[inputmode=decimal]').input_value()=='1.000'
        see(r,'Sonido activo')
        pair(6,v,r)
        # El cliente puede cambiar la selección sin perder el turno ni el importe ingresado.
        click(v,'Cambiar cantidad')
        click(v,'Agregar sello')
        click(v,'Actualizar en caja')
        see(r,'Usa 2 sellos')
        assert r.locator('[inputmode=decimal]').input_value()=='1.000'
        assert not r.get_by_text('Crédito del cliente',exact=True).count()
        r.locator('[inputmode=decimal]').fill('900')
        r.get_by_text('El descuento supera el importe.',exact=False).wait_for()
        assert r.get_by_role('button',name='Pedir confirmación').is_disabled()
        v.reload()
        see(v,'#2')
        see(v,'2 sellos · −$1.000')
        click(v,'Cambiar cantidad')
        click(v,'Quitar sello')
        click(v,'Actualizar en caja')
        see(r,'Usa 1 sello')
        assert r.locator('[inputmode=decimal]').input_value()=='900'
        r.locator('[inputmode=decimal]').fill('1.000')
        see(r,'+$25')
        click(r,'Pedir confirmación')
        see(v,'Aprobar canje')
        assert not v.get_by_role('button',name='Cambiar cantidad').count()
        see(v,'+$25')
        see(r,'Esperando confirmación del visitante')
        pair(7,v,r)
        shot(v,'canje')
        click(v,'Aprobar canje')
        see(v,'$425 de $500')
        r.get_by_text('Confirmado.',exact=False).first.wait_for()
        pair(8,v,r)
        assert r.evaluate('window.notas')==4
        org=page('organizacion')
        see(org,'Panel de la feria')
        assert not org.locator('.membership').count()
        assert not org.get_by_text('Tarifa de Seven Cats').count()
        assert not c.locator('.membership').count()
        assert not c.get_by_role('button',name='Administración').count()
        assert not v.locator('.membership').count()
        shot(r,'caja-responsable')
        click(r,'Administración')
        see(r,'Plan Inicial')
        see(r,'Editar beneficio')
        for title in ['Reporte mensual','Créditos otorgados','Créditos consumidos','Promociones aprovechadas']:
            see(r,title)
        assert not r.locator('.membership-edit').count()
        assert not r.locator('.membership-money').count()
        assert '$9.500' not in r.locator('body').inner_text()
        shot(r,'responsable')
        shot(org,'organizacion')
        red=page('superadmin',1280)
        see(red,'Resumen de la red')
        assert red.locator('.membership-compare button').count()==15
        shot(red,'red')
        with red.expect_download() as export:
            click(red,'Descargar CSV')
        with export.value.path().open(encoding='utf-8-sig') as stream:
            filas=list(csv.DictReader(stream,delimiter=';'))
        assert len(filas)==15 and filas[0]['Neto renovación ARS']=='10000,00'
        assert filas[1]['Neto renovación ARS']=='9500,00' and filas[1]['Canjes recibidos ARS']=='500,00'
        assert filas[1]['A pagar ARS']=='9500,00' and filas[1]['A favor ARS']=='0,00'
        assert filas[1]['Canjes reutilizados ARS']=='0,00' and filas[1]['Descuento por canjes ARS']=='500,00'
        assert all(fila['Cupo vencido ARS']=='' for fila in filas)
        assert filas[1]['Cuota a renovar ARS']=='10000,00' and filas[1]['Saldo a favor anterior ARS']=='0,00'
        assert float(filas[1]['Créditos disponibles'].replace(',','.'))==1095
        red.locator('.membership-shop select').select_option('1')
        red.locator('.membership-money summary').click()
        liquidacion=red.locator('.membership-money')
        liquidacion.get_by_text('$9.500',exact=True).wait_for()
        assert 'Canjes reutilizados' in liquidacion.inner_text()
        assert 'Cupo del plan sin usar' in liquidacion.inner_text()
        red.locator('.membership-edit summary').click()
        red.get_by_label('Nuevo plan').select_option('feria')
        click(red,'Aplicar plan')
        see(r,'Plan Feria')
        liquidacion.get_by_text('$20.500',exact=True).wait_for()
        assert '$20.500' not in r.locator('body').inner_text()
        click(red,'Feria')
        see(red,'Panel de la feria')
        click(red,'Reportes')
        see(red,'Resumen de la red')
        click(org,'Cerrar esta edición')
        click(org,'Confirmar')
        click(org,'Abrir otra edición')
        click(org,'Confirmar')
        see(org,'Cerrar esta edición')
        see(r,'Plan Feria')
        v.reload()
        see(v,'$425 de $500')
        see(v,'No pierdas tus sellos')
        click(v,'Crear una cuenta')
        see(v,'Creá tu cuenta')
        assert not v.locator('dialog [name=dni],dialog [name=clave],dialog [name=nombre]').count()
        shot(v,'registro')
        recovery=secrets.token_urlsafe(18)
        v.locator('[name=email]').fill('luna@example.test')
        v.locator('[name=password]').fill(recovery)
        click(v,'Crear mi cuenta')
        see(v,'Visitante')
        see(v,'$425 de $500')
        assert not v.locator('.guestSave').count()
        click(v,'Salir')
        see(v,'Entrá a la feria')
        v.context.close()
        other=page(w=320)
        click(other,'Continuar sin cuenta')
        see(other,'Invitado')
        see(other,'$0 de $500')
        ctx2=other.context
        ctx2.clear_cookies()
        other.reload()
        see(other,'Entrá a la feria')
        shot(other,'ingreso-320')
        other.locator('[name=email]').fill('LUNA@example.test')
        other.locator('[name=password]').fill(recovery)
        click(other,'Ingresar')
        see(other,'$425 de $500')
        click(other,'Movimientos')
        other.get_by_text('#1 · Tierra Roja',exact=False).wait_for()
        other.get_by_text('#2 · Nudo Sur',exact=False).wait_for()
        click(other,'Cerrar')
        # El perfil conserva un sello. Elegir una promoción, volver a escanear y rechazar.
        other.goto(url+'#p04')
        see(other,'Enviar a caja')
        shot(other,'eleccion-320')
        promo=page('p04c',320)
        click(promo,'Ver QR')
        other.get_by_role('button',name='Postal del lago',exact=False).click()
        see(other,'#3')
        see(promo,'Volver a caja · Turno #3')
        click(promo,'Volver a caja · Turno #3')
        see(promo,'Promoción · Postal del lago')
        assert not promo.locator('[inputmode=decimal]').count()
        assert not other.get_by_role('button',name='Cambiar cantidad').count()
        other.goto(url+'#p04')
        see(other,'#3')
        assert other.url==url
        click(promo,'Pedir confirmación')
        see(other,'Aprobar canje')
        click(other,'Rechazar')
        see(other,'Volver a elegir')
        see(other,'$425 de $500')
        assert other.locator('.stamp').count()==1
        click(other,'Volver a elegir')
        click(other,'Enviar a caja')
        see(other,'#4')
        other.goto(url+'#p03')
        see(other,'#4')
        other.get_by_text('Ya tenés un turno en otro puesto.',exact=False).wait_for()
        click(other,'Cancelar turno')
        see(other,'Volver a elegir')
        # Con el sonido apagado se conserva la señal visual. Las filas no se mezclan.
        anon=page(w=320)
        anon.goto(url+'#p01')
        click(anon,'Ver mi billetera')
        see(anon,'$0 de $500')
        anon.goto(url+'#p01')
        click(anon,'Enviar a caja')
        see(r1,'Nuevo turno #5')
        assert r1.evaluate('window.notas')==4
        other.goto(url+'#p01')
        click(other,'Agregar sello')
        click(other,'Enviar a caja')
        see(r1,'Nuevo turno #6')
        click(r1,'#6 · Visitante · 1 sello')
        see(r1,'Usa 1 sello')
        click(r1,'#5 · Invitado · Sin canje')
        see(r1,'Compra sin canje')
        assert r1.get_by_role('button',name='Agregar sello').count()==0
        assert r1.evaluate('window.notas')==4
        click(anon,'Cancelar turno')
        click(other,'Cancelar turno')
        see(r1,'Sin visitantes en fila')
        assert not errors,errors
        print('OK - QR, cantidad desde el celular, modificación, bloqueo de descuento excesivo, caja, aprobación, promoción, rechazo, persistencia, cierre y fila múltiple')
        browser.close()
finally:
    server.terminate()
    server.wait()
