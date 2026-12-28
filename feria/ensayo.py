"""Recorrido local con cuentas separadas y base efímera. Desde el repo, python feria/ensayo.py."""
import json, os, subprocess as sp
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
        chrome = Path('C:/Program Files/Google/Chrome/Application/chrome.exe')
        browser = pw.chromium.launch(executable_path=str(chrome) if chrome.exists() else None)
        errors = []
        def page(user=None,w=390):
            p=browser.new_context(viewport=dict(width=w,height=825),is_mobile=True,has_touch=True).new_page()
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
                p.screenshot(path=os.path.join(os.environ['FERIA_PREVIEW'],'piloto-'+file+'.png'),full_page=True)
        def invitado():
            ctx=pw.chromium.launch_persistent_context(perfil,executable_path=str(chrome) if chrome.exists() else None,
                                                      viewport=dict(width=390,height=825),is_mobile=True,has_touch=True)
            p=ctx.pages[0]
            p.set_default_timeout(8500)
            p.on('pageerror',lambda e:errors.append(str(e)))
            p.goto(url)
            return p
        v=invitado()
        see(v,'Entrá a la feria')
        shot(v,'ingreso')
        v.goto(url+'#p01')
        see(v,'Invitado')
        v.locator('.turn h3').filter(has_text='Tierra Roja · #1').wait_for()
        assert not v.locator('input[name=dni]').count()
        assert v.url==url
        v.reload()
        v.locator('.turn h3').filter(has_text='Tierra Roja · #1').wait_for()
        shot(v,'turno-invitado')
        c=page('p01c',360)
        c.locator('[inputmode=decimal]').fill('30.000')
        see(c,'+$1.350')
        shot(c,'caja')
        assert not c.get_by_text('Editar beneficio').count()
        click(c,'Pedir confirmación')
        click(v,'Confirmar compra')
        see(v,'$350 de $500')
        c.get_by_text('Confirmado.',exact=False).wait_for()
        # Cerrar el proceso y volver a abrir el perfil, sin inyectar cookies.
        v.context.close()
        v=invitado()
        see(v,'$350 de $500')
        shot(v,'billetera')
        r=page('p02r')
        see(r,'Editar beneficio')
        click(r,'Ver QR')
        link=r.locator('dialog a').get_attribute('href')
        assert link==url+'#p02'
        click(r,'Cerrar')
        v.goto(link)
        v.locator('.turn h3').filter(has_text='Nudo Sur · #2').wait_for()
        r.locator('[inputmode=decimal]').fill('1.000')
        click(r,'Agregar sello')
        click(r,'Pedir confirmación')
        see(v,'Aprobar canje')
        shot(v,'canje')
        click(v,'Aprobar canje')
        see(v,'$372,50 de $500')
        see(r,'$475')
        org=page('organizacion')
        see(org,'$152,50')
        shot(org,'organizacion')
        click(org,'Cerrar esta edición')
        click(org,'Confirmar')
        click(org,'Abrir otra edición')
        click(org,'Confirmar')
        see(org,'Cerrar esta edición')
        v.reload()
        see(v,'$372,50 de $500')
        click(v,'Guardar mi billetera')
        v.locator('[name=nombre]').fill('Luna')
        v.locator('[name=dni]').fill('11111111')
        recovery=v.locator('.privateKey').input_value()
        v.locator('dialog input[type=checkbox]').check()
        click(v,'Crear mi cuenta')
        v.get_by_text('Ese DNI o esa clave',exact=False).wait_for()
        assert recovery==v.locator('.privateKey').input_value()
        v.locator('[name=dni]').fill('12345678')
        click(v,'Crear mi cuenta')
        see(v,'Visitante')
        see(v,'$372,50 de $500')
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
        other.locator('[name=clave]').fill(recovery)
        click(other,'Ingresar')
        see(other,'$372,50 de $500')
        click(other,'Movimientos')
        other.get_by_text('#1 · Tierra Roja',exact=False).wait_for()
        other.get_by_text('#2 · Nudo Sur',exact=False).wait_for()
        assert not errors,errors
        print('OK - QR sin registro, compra, canje, cierre, cookies, alta y acceso desde otro navegador')
        browser.close()
finally:
    server.terminate()
    server.wait()
