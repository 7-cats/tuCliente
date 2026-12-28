"""Revisión automática de la plantilla impresa en una sala de prueba."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
here=Path(__file__).resolve().parent
url=sys.argv[1].strip()
out=here.parents[2]/'outputs'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='C:/Program Files/Google/Chrome/Application/chrome.exe',headless=True)
 t=b.new_page(viewport={'width':800,'height':910})
 pilot='--piloto' in sys.argv
 if pilot:
  private=here.parent/'.tucliente-piloto/feria/Accesos.html'
  t.goto(private.as_uri())
  assert t.locator('section a').count()==33
  assert t.locator('section a').first.get_attribute('href').split('#')[0]==url
  t.locator('section a').first.click()
  t.get_by_text('Panel de la feria').wait_for(timeout=8500)
  assert t.url==url
  t.goto(url+'#carteles')
 else:
  t.goto(url+'#carteles')
 t.locator('.posters section').first.wait_for(timeout=7500)
 t.evaluate('document.fonts.ready')
 assert t.locator('.posters section').count()==15
 checker=b.new_page()
 checker.add_script_tag(path=str(here.parent/'node_modules/jsqr/dist/jsQR.js'))
 import base64
 for i in range(15):
  qr=t.locator('.posters section').nth(i).locator('svg').last.screenshot()
  target=checker.evaluate("""async data=>{let img=new Image();img.src='data:image/png;base64,'+data;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;let ctx=c.getContext('2d');ctx.drawImage(img,0,0);return jsQR(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height)?.data}""",base64.b64encode(qr).decode())
  assert target==url+'#p%02d'%(i+1),target
  if pilot and i<2:
   (out/('tuCliente-puesto-%02d.png'%(i+1))).write_bytes(qr)
 print('15/15 QR correctos')
 t.pdf(path=str(out/('tuCliente-carteles-piloto.pdf' if pilot else 'tuCliente-carteles-ensayo.pdf')),format='A4',print_background=True,margin={'top':'14mm','left':'12mm','bottom':'14mm','right':'12mm'})
 if pilot:
  assert t.request.post(url+'api/salir',data={}).ok
  assert t.request.get(url+'api/feria').status==401
  assert t.request.get(url+'.tucliente-piloto/feria/Accesos.html').status==404
 else:
  t.screenshot(path=str(out/'feria-cartel.png'))
 b.close()
