import React, { useEffect, useRef, useState } from 'react';

function cerrar(ctx) {
  if (!ctx) return;
  ctx.onstatechange = null;
  if (ctx.state !== 'closed') ctx.close().catch(() => {});
}

// La prueba y el aviso usan el mismo timbre, generado localmente.
function sonar(ctx) {
  if (ctx?.state !== 'running') return;
  const inicio = ctx.currentTime;
  for (const [frecuencia, demora] of [
    [660, 0],
    [880, 0.12],
  ]) {
    const nota = ctx.createOscillator();
    const volumen = ctx.createGain();
    const t = inicio + demora;
    nota.frequency.value = frecuencia;
    volumen.gain.setValueAtTime(0, t);
    volumen.gain.linearRampToValueAtTime(0.16, t + 0.01);
    volumen.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    nota.connect(volumen).connect(ctx.destination);
    nota.start(t);
    nota.stop(t + 0.33);
  }
  try {
    navigator.vibrate?.(90);
  } catch {
    // La vibración es opcional y puede estar restringida por el navegador.
  }
}

export function AlertaTurnos({ s, offline = false }) {
  const audio = useRef(null);
  const anterior = useRef(null);
  const [activo, activar] = useState(false);
  const [fallo, avisar] = useState(false);
  const [nuevos, mostrar] = useState(null);
  const puesto = s.ed + '/' + s.i + '/' + s.role;
  const atendiendo = !offline && !s.closed && s.shops[s.i].active;

  useEffect(
    () => () => {
      cerrar(audio.current);
      audio.current = null;
    },
    [],
  );

  function falloDeAudio() {
    cerrar(audio.current);
    audio.current = null;
    activar(false);
    avisar(true);
  }

  async function alternar() {
    avisar(false);
    const apagar = audio.current?.state === 'running';
    cerrar(audio.current);
    audio.current = null;
    activar(false);
    if (apagar) return;
    let ctx;
    try {
      // El navegador móvil necesita que el audio se inicie con un toque.
      const Contexto = window.AudioContext || window.webkitAudioContext;
      ctx = new Contexto();
      audio.current = ctx;
      ctx.onstatechange = () => activar(ctx.state === 'running');
      if (ctx.state !== 'running') await ctx.resume();
      if (audio.current !== ctx) return;
      activar(ctx.state === 'running');
      sonar(ctx);
    } catch {
      if (ctx && audio.current !== ctx) return;
      falloDeAudio();
    }
  }

  useEffect(() => {
    const previo = anterior.current;
    const mismaFila = atendiendo && previo?.puesto === puesto;
    // Los números son crecientes. La primera lectura solo establece el punto de partida.
    let ultimo = mismaFila ? previo.ultimo : 0;
    const ids = [];
    for (const turno of s.queue) {
      if (mismaFila && turno.stage === 'wait' && turno.id > previo.ultimo) ids.push(turno.id);
      ultimo = Math.max(ultimo, turno.id);
    }
    anterior.current = atendiendo ? { puesto, ultimo } : null;
    if (!mismaFila) mostrar(null);
    if (ids.length) {
      mostrar(ids);
      try {
        sonar(audio.current);
      } catch {
        falloDeAudio();
      }
    }
  }, [s.queue, puesto, atendiendo]);

  useEffect(() => {
    if (!nuevos) return;
    const timer = setTimeout(() => mostrar(null), 7000);
    return () => clearTimeout(timer);
  }, [nuevos]);

  const fila =
    atendiendo && nuevos ? nuevos.filter((id) => s.queue.some((t) => t.id === id && t.stage === 'wait')) : [];
  const aviso =
    fila.length === 1
      ? 'Nuevo turno #' + fila[0]
      : fila.length
        ? 'Nuevos turnos #' +
          fila.slice(0, 3).join(', #') +
          (fila.length > 3 ? ' y ' + (fila.length - 3) + ' más' : '')
        : '';

  return (
    <div className="turnAlerts">
      <button
        type="button"
        className="soundToggle"
        aria-pressed={activo}
        title={activo ? 'Silenciar avisos' : 'Probar y activar avisos'}
        onClick={alternar}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 10a7 7 0 0 1 14 0c0 4 2 5 2 7H3c0-2 2-3 2-7ZM10 20a2.3 2.3 0 0 0 4 0" />
          {activo && <path d="M2 7Q2 4 5 2M22 7Q22 4 19 2" />}
        </svg>
        {activo ? 'Sonido activo' : 'Activar sonido'}
      </button>
      <span className="turnArrival" role="status" aria-atomic="true">
        {aviso}
      </span>
      {fallo && (
        <small role="status" className="soundWarning">
          Sin sonido. Te avisamos en pantalla.
        </small>
      )}
    </div>
  );
}
