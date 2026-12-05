import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { FaCheck } from 'react-icons/fa';
import API from '../services/api';
import { mensajeDeError } from '../services/errores';
import BotonImprimir from './impresion/BotonImprimir';
import { imprimirPdf } from './impresion/imprimirPdf';
import './AnexoVenta.css';

/**
 * Anexo a compra (2026-12-05; existió antes en el otro equipo y se perdió del frontend).
 * La hoja de Lottus para llenar a mano con el número de la venta: dos copias, carta, a doble
 * cara, en esta computadora o en la Ricoh de la oficina. La arma el servidor
 * (ordenes/anexos.py con la plantilla ordenes/plantillas/anexo-compra.pdf) y marca la venta.
 * Junto al botón, muy discreto, «Anexo impreso» si la venta ya tiene uno.
 */
export default function AnexoVenta({ venta, onImpreso, className = '' }) {
  const [error, setError] = useState('');
  const [enlace, setEnlace] = useState(''); // el navegador bloqueó la pestaña del PDF
  const anulada = venta.estado === 'anulada';
  const titulo = `Anexo a compra No. ${venta.id}`;

  const imprimirLocal = async () => {
    setError('');
    setEnlace('');
    try {
      const { data } = await API.post(`/ventas/${venta.id}/anexo/`);
      setEnlace(imprimirPdf(data.pdf) || '');
      onImpreso?.(venta.id);
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo preparar el anexo. Intenta de nuevo.'));
    }
  };

  const enviarOficina = async ({ impresora }) => {
    setError('');
    const { data } = await API.post(`/ventas/${venta.id}/anexo/imprimir/`, { impresora });
    onImpreso?.(venta.id);
    return data;
  };

  return (
    <span className={`anexo-venta ${className}`.trim()}>
      <BotonImprimir variant="secondary" size="sm" titulo={titulo} paginas={2} copiasOficina={2}
        imprimirLocal={imprimirLocal} enviarOficina={enviarOficina} disabled={anulada}
        title={anulada ? 'La venta está anulada' : 'Hoja para llenar a mano con el número de la venta'}>
        Anexo
      </BotonImprimir>
      {venta.tiene_anexo && <small className="anexo-venta__marca"><FaCheck aria-hidden="true" /> Anexo impreso</small>}
      {enlace && <a className="anexo-venta__enlace" href={enlace} target="_blank" rel="noreferrer" onClick={() => setEnlace('')}>Abrir el anexo para imprimir</a>}
      {error && <small className="anexo-venta__error" role="alert">{error}</small>}
    </span>
  );
}

AnexoVenta.propTypes = {
  venta: PropTypes.shape({ id: PropTypes.number.isRequired, estado: PropTypes.string, tiene_anexo: PropTypes.bool }).isRequired,
  onImpreso: PropTypes.func,
  className: PropTypes.string,
};
