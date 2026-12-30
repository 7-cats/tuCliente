import React, { useRef, useState } from 'react';
import { Icon } from '../src/components/Icon';
import { Product } from './arte';
import { no, S, peso, maxBeneficios, maxFotoBytes, ladoFoto } from './modelo.mjs';
import { beneficios, catalogoVisitante, progreso } from './progreso.mjs';
export { beneficios };

export const fmt = (n) => n + ' sello' + (n === 1 ? '' : 's');

export function Foto({ src, i, alt = '' }) {
  const [fallida, marcar] = useState(null);
  return src && fallida !== src ? (
    <img loading="lazy" src={src} alt={alt} onError={() => marcar(src)} />
  ) : (
    <Product i={i} />
  );
}

export function FotoConProgreso({ b, i, porcentaje }) {
  const parcial = porcentaje > 0 && porcentaje < 100;
  return (
    <>
      <Foto src={b.photo} i={i} />
      <span
        aria-hidden="true"
        className={parcial ? 'offerProgress partial' : 'offerProgress'}
        style={{ '--avance': porcentaje + '%' }}
      />
    </>
  );
}

export function ElegirBeneficios({ p, i, credit, pedir, bloqueado }) {
  const publicados = catalogoVisitante([p], credit);
  if (!publicados.length) return null;
  return (
    <div className="shopOffers">
      <h3>Beneficios del puesto</h3>
      {publicados.map(({ b, falta, porcentaje, mensaje }) => (
        <button className="reward" key={b.id} disabled={bloqueado || falta > 0} onClick={() => pedir(b)}>
          <span className="offerThumb">
            <FotoConProgreso b={b} i={i} porcentaje={porcentaje} />
          </span>
          <span>
            <strong>{b.title}</strong>
            {falta > 0 && <small>{mensaje}</small>}
          </span>
          <b>{falta ? fmt(b.cost) : 'Pedir por ' + fmt(b.cost)}</b>
        </button>
      ))}
    </div>
  );
}

export function BeneficiosPuesto({ p, i, editar, cerrado, ocupado }) {
  const lista = beneficios(p);
  const bloqueado = cerrado || !p.active || ocupado;
  return (
    <div className="shopOffers">
      <h3>Beneficios del puesto</h3>
      {lista.map((b) => (
        <div key={b.id} className="shopOffer">
          <div className="offerThumb">
            <Foto src={b.photo} i={i} />
          </div>
          <div>
            <strong>{b.title}</strong>
            <small>
              {fmt(b.cost)} · {b.offer ? 'Publicado' : 'En pausa'}
            </small>
          </div>
          {editar && (
            <button
              className="soft"
              disabled={bloqueado}
              onClick={() => editar(b)}
              aria-label={'Editar beneficio ' + b.title}
            >
              <Icon name="edit" size={16} />
              {lista.length === 1 ? 'Editar beneficio' : 'Editar'}
            </button>
          )}
        </div>
      ))}
      {!lista.length && !editar && <small>Sin beneficios publicados.</small>}
      {editar && (
        <>
          {lista.length < maxBeneficios ? (
            <button className="outline" disabled={bloqueado} onClick={() => editar(null)}>
              <Icon name="plus" size={19} /> Agregar beneficio
            </button>
          ) : (
            <small>Alcanzaste los {maxBeneficios} beneficios. Podés editar uno existente.</small>
          )}
          {ocupado && <small>Terminá los turnos del puesto para modificar los beneficios.</small>}
        </>
      )}
    </div>
  );
}

// El archivo original nunca sale del teléfono. Se reduce y se exporta sin metadatos.
async function prepararFoto(archivo) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(archivo.type))
    throw Error('Elegí una foto JPG, PNG o WebP.');
  if (archivo.size > 16 * 1024 * 1024) throw Error('Elegí una imagen de hasta 16 MB.');
  let imagen;
  try {
    imagen = await createImageBitmap(archivo);
    const escala = Math.min(1, ladoFoto / Math.max(imagen.width, imagen.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(imagen.width * escala));
    lienzo.height = Math.max(1, Math.round(imagen.height * escala));
    const ctx = lienzo.getContext('2d');
    ctx.fillStyle = '#fffefa';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    for (const calidad of [0.86, 0.74, 0.6, 0.45]) {
      const jpeg = lienzo.toDataURL('image/jpeg', calidad).split(',')[1];
      if (jpeg && jpeg.length <= (maxFotoBytes * 4) / 3) return jpeg;
    }
  } catch {
    throw Error('No pudimos abrir esa foto. Probá con un JPG, PNG o WebP.');
  } finally {
    imagen?.close();
  }
  throw Error('No pudimos reducir esa foto. Probá con otra más chica.');
}

export function EditorBeneficio({ i, actual, guardar, bloqueado, ocupado }) {
  // undefined mantiene la imagen, null la quita. La edición conserva la revisión con la que se abrió.
  const [foto, cambiar] = useState();
  const [procesando, procesar] = useState(false);
  const [error, avisar] = useState('');
  const archivo = useRef(null);
  const vista = foto === undefined ? actual?.photo : foto && 'data:image/jpeg;base64,' + foto;
  const deshabilitado = bloqueado || procesando;
  async function elegir(e) {
    const nueva = e.target.files[0];
    if (!nueva) return;
    e.target.value = '';
    avisar('');
    procesar(true);
    try {
      cambiar(await prepararFoto(nueva));
    } catch (err) {
      avisar(err.message);
    } finally {
      procesar(false);
    }
  }
  function enviar(e) {
    e.preventDefault();
    if (deshabilitado || ocupado) return;
    const d = new FormData(e.currentTarget);
    const title = d.get('title').trim();
    if (title.length < 2) return avisar('Escribí un nombre de al menos dos caracteres.');
    guardar({
      kind: 'offer',
      i,
      title,
      cost: Number(d.get('cost')),
      offer: d.has('offer'),
      ...(actual ? { offerId: actual.id, revision: actual.revision } : { create: true }),
      ...(foto !== undefined && { photo: foto }),
    });
  }
  return (
    <form className="stack offerEditor" onSubmit={enviar}>
      <h2>{actual ? 'Editar beneficio' : 'Nuevo beneficio'}</h2>
      <div className="photoEditor">
        <div className="offerThumb">
          <Foto src={vista} i={i} alt="Vista previa del beneficio" />
        </div>
        <div>
          <input
            hidden
            type="file"
            ref={archivo}
            aria-label="Foto del beneficio"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={elegir}
            disabled={deshabilitado}
          />
          <button
            type="button"
            className="soft"
            disabled={deshabilitado}
            onClick={() => archivo.current.click()}
          >
            {procesando ? 'Preparando…' : vista ? 'Cambiar foto' : 'Subir foto'}
          </button>
          {vista ? (
            <button
              type="button"
              className="cancel"
              disabled={deshabilitado}
              onClick={() => {
                cambiar(null);
                avisar('');
              }}
            >
              Quitar foto
            </button>
          ) : (
            <small>Opcional · Hasta 16 MB</small>
          )}
        </div>
      </div>
      {error && (
        <small role="alert" className="warn">
          {error}
        </small>
      )}
      <label>
        Nombre
        <input
          name="title"
          defaultValue={actual?.title}
          required
          minLength="2"
          maxLength="32"
          placeholder="Ej. Cuenco de cerámica"
        />
      </label>
      <label>
        Precio en sellos
        <input
          type="number"
          inputMode="numeric"
          defaultValue={actual?.cost ?? 1}
          required
          min="1"
          max="50"
          name="cost"
        />
      </label>
      <label className="check">
        <input type="checkbox" name="offer" defaultChecked={actual?.offer ?? true} />
        Publicado en el catálogo
      </label>
      {ocupado && <small role="status">Hay turnos en curso. Vas a poder guardar cuando terminen.</small>}
      <button className="cta" disabled={deshabilitado || ocupado}>
        {actual ? 'Guardar cambios' : 'Guardar beneficio'}
      </button>
    </form>
  );
}

export function DetalleBeneficio({ i, p, elegido, credit, pedir, volver, bloqueado }) {
  const actual = beneficios(p).find((b) => b.id === elegido.id && b.offer);
  if (!p.active || !actual || actual.revision !== elegido.revision)
    return (
      <>
        <h2>Este beneficio cambió</h2>
        <button className="outline" onClick={volver}>
          Ver opciones del puesto
        </button>
      </>
    );
  const { falta, porcentaje, mensaje } = progreso(actual.cost, credit);
  return (
    <>
      <div className="drawing offerDetail">
        <FotoConProgreso b={actual} i={i} porcentaje={porcentaje} />
      </div>
      <small>
        Puesto {no(i)} · {p.name}
      </small>
      <h2>{actual.title}</h2>
      <div className="row">
        <strong>{fmt(actual.cost)}</strong>
        <span>
          Tenés {fmt(Math.floor(credit / S))}
          {credit % S > 0 && ' + ' + peso(credit % S)}
        </span>
      </div>
      {falta > 0 && <p>{mensaje} para canjearlo.</p>}
      <button className="cta" disabled={bloqueado || falta > 0} onClick={() => pedir(actual)}>
        Pedir por {fmt(actual.cost)}
      </button>
      <button className="outline" onClick={volver}>
        Ver opciones del puesto
      </button>
    </>
  );
}
