"""Ensayo aislado con dos contextos. No modifica la sala compartida."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os,subprocess as sp
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
tmp=TemporaryDirectory(prefix='tucliente-demo-')
out=Path(tmp.name)
sp.run(['node','armar.mjs',str(out/'tuCliente-feria.html')],cwd=root,check=True)
server=sp.Popen(['node','servidor.mjs'],cwd=root,env=dict(os.environ,FERIA_HOST='127.0.0.1',FERIA_PORT='4187'),stdout=sp.PIPE,text=True)
try:
 url=server.stdout.readline().strip()
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True,args=['--use-fake-device-for-media-stream'])
  def page(width):
   p=b.new_page(viewport=dict(width=width,height=826));p.set_default_timeout(6500)
   p.on('pageerror',lambda e:print('Error:',e));return p
  def click(p,t):p.get_by_role('button',name=t,exact=True).click()
  def see(p,t):p.get_by_text(t,exact=True).first.wait_for()
  def shot(p,f):
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   p.mouse.move(0,0);p.evaluate('document.fonts.ready');p.screenshot(path=str(out/('feria-'+f+'.png')),full_page=True)
  v=page(390);c=page(390)
  c.goto(url);click(c,'Puesto');click(c,'Ver QR')
  q=c.locator('dialog a').get_attribute('href')
  assert q==url+'#p01'
  click(c,'Cerrar')
  v.goto(q);v.locator('input[name=alias]').fill('Cielo');click(v,'Avisar a Tierra Roja')
  c.locator('input[placeholder="$ 12.000"]').fill('12.000');see(c,'+$600')
  shot(c,'caja')
  click(c,'Pedir confirmación');click(v,'Confirmar compra')
  see(v,'$100 de $500');assert v.locator('.stamp').count()==1
  c.get_by_label('Puesto',exact=True).select_option('7')
  click(v,'08 Café del Río');click(v,'Estoy en este puesto')
  def cafe():
   assert v.get_by_label('Sellos elegidos').inner_text()=='0'
   click(v,'Agregar sello')
   assert v.get_by_role('button',name='Agregar sello').is_disabled()
   click(v,'Avisar a Café del Río')
   see(c,'Usa 1 sello')
   assert not c.get_by_role('button',name='Agregar sello').count()
   c.get_by_placeholder('$ 12.000').fill('400')
   assert c.get_by_role('button',name='Pedir confirmación').is_disabled()
   c.get_by_placeholder('$ 12.000').fill('6.000')
   assert not c.locator('input[type=checkbox]').count()
   see(c,'+$275')
   click(c,'Pedir confirmación');see(v,'Aprobar canje')
  cafe();click(v,'Rechazar');see(c,'Sin visitantes en fila');assert v.locator('.stamp').count()==1
  click(v,'Estoy en un puesto');click(v,'Elegir puesto manualmente');cafe()
  shot(v,'canje');click(v,'Aprobar canje');see(c,'Sin visitantes en fila')
  see(v,'$375 de $500');assert v.locator('.stamp').count()==0
  click(c,'Organización');c.set_viewport_size(dict(width=1200,height=850));shot(c,'organizacion')
  assert c.locator('tbody tr').count()==15
  with c.expect_download() as info:click(c,'Descargar edición CSV')
  assert len(info.value.path().read_text('utf-8-sig').splitlines())==16
  click(c,'Cerrar esta edición');click(c,'Confirmar');click(c,'Abrir otra edición');click(c,'Confirmar')
  see(v,'Fin de semana 2 · 15 puestos');see(v,'$375 de $500')
  click(c,'Aporte de prueba · 5%');c.get_by_role('slider').focus();c.keyboard.press('ArrowLeft');click(c,'Aplicar al ensayo');see(c,'Aporte de prueba · 4%')
  print('Registro, aviso, compra, rechazo, canje, CSV, cierre, saldo y cambio de tasa OK')
  d=page(320);d.goto((out/'tuCliente-feria.html').as_uri())
  click(d,'Lista');d.get_by_label('Buscar puesto').fill('ceramica');assert d.locator('.lineBtn').count()==2
  click(d,'Plano');click(d,'02 Nudo Sur')
  d.locator('dialog').get_by_role('button',name='Llavero tejido').click()
  click(d,'Simular la caja')
  click(d,'Pedir confirmación');click(d,'Ver como visitante');click(d,'Aprobar canje');see(d,'$0 de $500')
  assert d.locator('.stamp').count()==2
  d.reload();see(d,'Mis sellos');see(d,'2 sellos disponibles');assert d.locator('.stamp').count()==2
  click(d,'Organización');assert d.evaluate('document.documentElement.scrollWidth<=innerWidth')
  print('Archivo local, promoción, persistencia y 320px OK')
  b.close()
finally:
 server.terminate();server.wait()
 tmp.cleanup()
