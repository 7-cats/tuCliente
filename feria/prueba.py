from playwright.sync_api import sync_playwright
from pathlib import Path
import sys
out=Path('../../../outputs').resolve()
url=sys.argv[1] if len(sys.argv)>1 else (out/'tuCliente-feria.html').as_uri()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path="C:/Program Files/Google/Chrome/Application/chrome.exe",headless=True)
 t=b.new_page(viewport={'width':1360,'height':900})
 t.on('pageerror',lambda e: print('Error:',e))
 t.goto(url)
 t.get_by_text('Mis sellos',exact=True).wait_for(timeout=4000)
 t.evaluate('document.fonts.ready')
 for x in [1360,390,320,768,1024]:
  t.set_viewport_size({'width':x,'height':840})
  print(x,t.evaluate('document.documentElement.scrollWidth'))
  t.screenshot(path=str(out/('feria-'+str(x)+'.png')),full_page=True)
 b.close()
