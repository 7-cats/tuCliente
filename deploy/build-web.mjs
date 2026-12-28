import { mkdir, writeFile } from 'node:fs/promises';
import { armar } from '../feria/armar.mjs';
const html = await armar('Real.jsx');
const start = html.indexOf('<script>'),
  end = html.lastIndexOf('</script>');
if (start < 0 || end <= start) throw Error('No se encontró la aplicación.');
await mkdir('dist-feria', { recursive: true });
await writeFile('dist-feria/feria.js', html.slice(start + 8, end));
await writeFile(
  'dist-feria/index.html',
  html.slice(0, start) + '<script src="/feria.js"></script>' + html.slice(end + 9),
);
