import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Icon } from '../src/components/Icon';

function mensajeCamara(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Habilitá la cámara en los permisos de este sitio y volvé a intentar.';
    case 'NotFoundError':
      return 'No encontramos una cámara en este dispositivo.';
    case 'NotReadableError':
      return 'No pudimos usar la cámara. Si está abierta en otra app, cerrala y volvé a intentar.';
    default:
      return 'No pudimos abrir la cámara. Podés volver a intentar o elegir el puesto de la lista.';
  }
}

export function EscanerPuesto({ cantidad, cartel, elegir, manual }) {
  const video = useRef(null);
  const alLeer = useRef(elegir);
  const [intento, reintentar] = useState(0);
  const [fallo, error] = useState('');
  const [estado, informar] = useState('Esperando permiso para usar la cámara…');

  // Mantener el lector abierto entre las actualizaciones de la billetera.
  useEffect(() => {
    alLeer.current = elegir;
  }, [elegir]);

  useEffect(() => {
    const visor = video.current;
    const puestos = new Map(Array.from({ length: cantidad }, (_, i) => [cartel(i), i]));
    let stream, timer;
    let cerrado = false;

    function detener() {
      cerrado = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((pista) => pista.stop());
      if (visor.srcObject === stream) visor.srcObject = null;
    }
    function interrumpir(mensaje) {
      if (cerrado) return;
      detener();
      error(mensaje);
    }
    function pausar() {
      interrumpir('La cámara se pausó. Volvé a abrirla para escanear el cartel.');
    }
    function visibilidad() {
      if (document.hidden) pausar();
    }

    // Leer solo el cuadrado visible. Los fotogramas nunca salen del navegador.
    const lienzo = document.createElement('canvas');
    const ctx = lienzo.getContext('2d', { willReadFrequently: true });
    function leer() {
      if (cerrado) return;
      const { videoWidth: ancho, videoHeight: alto } = visor;
      const lado = Math.min(ancho, alto);
      if (visor.readyState >= 2 && lado) {
        const px = Math.min(lado, 560);
        if (lienzo.width !== px || lienzo.height !== px) {
          lienzo.width = px;
          lienzo.height = px;
        }
        let qr;
        try {
          ctx.drawImage(visor, (ancho - lado) / 2, (alto - lado) / 2, lado, lado, 0, 0, px, px);
          qr = jsQR(ctx.getImageData(0, 0, px, px).data, px, px);
        } catch {
          interrumpir('No pudimos leer la imagen de la cámara. Volvé a intentar.');
          return;
        }
        if (qr) {
          // Nunca navegar al contenido del QR. Solo se aceptan los carteles de esta feria.
          if (puestos.has(qr.data)) {
            detener();
            alLeer.current(puestos.get(qr.data));
            return;
          }
          informar('Ese QR no es de un puesto de esta feria.');
        }
      }
      timer = setTimeout(leer, 180);
    }

    async function abrir() {
      if (!window.isSecureContext)
        return interrumpir('Para usar la cámara, abrí TuCliente con HTTPS en el navegador del celular.');
      if (!navigator.mediaDevices?.getUserMedia || !ctx)
        return interrumpir('Este navegador no permite usar la cámara. Probá en Safari o Chrome.');
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        // El permiso puede llegar después de cerrar el diálogo o pasar a la lista.
        if (cerrado) return detener();
        stream.getVideoTracks()[0].addEventListener('ended', pausar, { once: true });
        visor.srcObject = stream;
        await visor.play();
        if (cerrado) return;
        informar('Centrá el QR del cartel dentro del recuadro.');
        leer();
      } catch (e) {
        interrumpir(mensajeCamara(e));
      }
    }
    document.addEventListener('visibilitychange', visibilidad);
    window.addEventListener('pagehide', pausar);
    abrir();
    return () => {
      document.removeEventListener('visibilitychange', visibilidad);
      window.removeEventListener('pagehide', pausar);
      detener();
    };
  }, [cantidad, cartel, intento]);

  return (
    <div className="lectorPuesto">
      <h2>Escaneá el QR del puesto</h2>
      <div className="visorPuesto" hidden={!!fallo}>
        <video ref={video} autoPlay muted playsInline aria-label="Cámara para leer el cartel" />
        <span aria-hidden="true" />
      </div>
      <p role="status">{fallo || estado}</p>
      {fallo && (
        <button
          className="cta"
          onClick={() => {
            error('');
            informar('Esperando permiso para usar la cámara…');
            reintentar(intento + 1);
          }}
        >
          <Icon name="refresh" /> Volver a intentar
        </button>
      )}
      <button className="outline" onClick={manual}>
        <Icon name="store" /> Elegir puesto manualmente
      </button>
    </div>
  );
}
