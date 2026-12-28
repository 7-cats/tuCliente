import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir = fileURLToPath(new URL('.', import.meta.url));
export async function armar(entry = 'demo.jsx') {
  const [js, css] = await Promise.all(
    [entry, 'feria.css'].map(
      async (f) =>
        (
          await build({
            entryPoints: [f],
            absWorkingDir: dir,
            loader: { '.woff2': 'dataurl' },
            // La imagen de Docker compila sin tsconfig.json. También los iconos TSX
            // deben importar el runtime JSX sin depender de una variable React global.
            jsx: 'automatic',
            write: false,
            bundle: true,
            minify: true,
            define: { 'process.env.NODE_ENV': '"production"' },
          })
        ).outputFiles[0].text,
    ),
  );
  const licenses = await Promise.all(
    [
      'LICENSE-fredoka.txt',
      'LICENSE-space-grotesk.txt',
      '../node_modules/react/LICENSE',
      '../node_modules/react-dom/LICENSE',
      '../node_modules/qrcode.react/LICENSE',
      '../node_modules/jsqr/LICENSE',
    ].map((f) => readFile(path.resolve(dir, f), 'utf8')),
  );
  return (
    '<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Feria de artesanos · tuCliente</title><style>' +
    css +
    '</style></head><body><div id="app"></div><script>' +
    js.replaceAll('</script', '<\\/script') +
    '</script><!--' +
    licenses.join('\n').replaceAll('--', '—') +
    '--></body></html>'
  );
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  await writeFile(process.argv[2] || 'feria.html', await armar());
