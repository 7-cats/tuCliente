import React from 'react';
import { Icon } from '../src/components/Icon';
import { S, peso as $ } from './modelo.mjs';

export function SelectorSellos({ credit, n, onChange, disabled }) {
  const disponibles = Math.floor(credit / S);
  const limite = Math.min(disponibles, Math.floor(999999999 / S));
  if (!disponibles)
    return (
      <div className="firstStamp">
        <Icon name="ticket" size={26} />
        <div>
          <strong>Tu primer sello</strong>
          <small>
            {credit
              ? 'Te faltan ' + $(S - credit) + ' de crédito para conseguirlo.'
              : 'Con ' + $(S) + ' de crédito obtenés un sello para tu próxima compra.'}
          </small>
        </div>
      </div>
    );
  return (
    <div className="stampPicker" role="group" aria-label="Sellos para esta compra">
      <div className="pickerTop">
        <Icon name="ticket" size={21} />
        <span>Tenés {disponibles === 1 ? '1 sello' : disponibles + ' sellos'}</span>
        <span>{$(S)} c/u</span>
      </div>
      <strong>¿Cuántos querés usar?</strong>
      <div className="pickerControl">
        <button
          type="button"
          aria-label="Quitar sello"
          disabled={disabled || n === 0}
          onClick={() => onChange(n - 1)}
        >
          −
        </button>
        <output aria-label="Sellos elegidos">{n}</output>
        <button
          type="button"
          aria-label="Agregar sello"
          disabled={disabled || n >= limite}
          onClick={() => onChange(n + 1)}
        >
          +
        </button>
      </div>
      <div className="pickerTotal" role="status">
        <span>Descuento</span>
        <b>
          {n > 0 ? '−' : ''}
          {$(n * S)}
        </b>
      </div>
    </div>
  );
}
