import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const plataforma = process.argv[2];
if (!['android', 'ios', 'produccion'].includes(plataforma)) throw new Error('Elegí android, ios o produccion.');
const produccion = plataforma === 'produccion';
const api = produccion ? process.env.VITE_PILOTO_API?.trim() : '';
if (produccion) {
  const url = api && new URL(api);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Configurá VITE_PILOTO_API con el origen HTTPS del servidor, sin credenciales ni rutas.');
  }
}

function ejecutar(comando, args, cwd = process.cwd()) {
  const proceso = spawnSync(comando, args, {
    cwd, stdio: 'inherit', windowsHide: true,
    env: { ...process.env, VITE_PILOTO_LAN: produccion ? '0' : '1', VITE_PILOTO_API: api },
  });
  if (proceso.error) throw proceso.error;
  if (proceso.status !== 0) process.exit(proceso.status ?? 1);
}

ejecutar(process.execPath, [process.env.npm_execpath, 'run', 'build:piloto']);
const plataformas = produccion ? ['android', 'ios'] : [plataforma];
for (const destino of plataformas) {
  ejecutar(process.execPath, [resolve('node_modules/@capacitor/cli/bin/capacitor'), 'sync', destino]);
}
if (plataforma === 'android') {
  const tareas = [':app:assembleDebug', '--max-workers=3', '--console=plain'];
  if (process.platform === 'win32') ejecutar('cmd.exe', ['/d', '/c', 'gradlew.bat', ...tareas], 'android');
  else ejecutar('sh', ['./gradlew', ...tareas], 'android');
  console.log('APK de prueba en android/app/build/outputs/apk/debug/app-debug.apk');
}
