import { Icon } from '../components/Icon';

export async function leerImagen(archivo: File) {
  const imagen = new Image();
  const url = URL.createObjectURL(archivo);
  try {
    imagen.src = url;
    await imagen.decode();
    const canvas = document.createElement('canvas');
    const factor = Math.min(1, 2200 / Math.max(imagen.naturalWidth, imagen.naturalHeight));
    canvas.width = Math.round(imagen.naturalWidth * factor);
    canvas.height = Math.round(imagen.naturalHeight * factor);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error();
    ctx.drawImage(imagen, 0, 0, canvas.width, canvas.height);
    const jsQR = (await import('jsqr')).default;
    const qr = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data,canvas.width,canvas.height);
    if (!qr) throw new Error();
    return qr.data;
  } catch { throw new Error('No pudimos leer el QR. Probá con una foto más cercana y bien iluminada.'); }
  finally { URL.revokeObjectURL(url); }
}


export function LectorQr({ ocupado, leer }: { ocupado: boolean; leer: (foto: File) => void }) {
  return <div className="tc-pair tr-fotos">{[true,false].map(camara =>
        <label className="tr-foto" key={String(camara)}><Icon name={camara ? 'qr' : 'receipt'} size={22}/>
          {camara ? 'Tomar foto del QR' : 'Elegir foto del QR'}
          <input className="tc-reader" type="file" accept="image/*" capture={camara ? 'environment' : undefined} disabled={ocupado} onChange={e => {
            const foto = e.target.files?.[0];
            if (foto) void leer(foto);
            e.target.value = '';
          }}/>
        </label>)}</div>;
}
