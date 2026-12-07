import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { FaBan, FaKeyboard, FaPrint } from 'react-icons/fa';
import API from '../../services/api';
import { mensajeDeError } from '../../services/errores';
import { Button, Modal } from '../ui';
import { fechaCorta } from './reciboImpresoDocumento';
import './RecibosImpresos.css';

const DIAS_AVISO = 3;
const diasDesde = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);

/**
 * Recibos impresos por digitalizar (2026-12-07): hojas con número que se pidieron para llenar
 * a mano y todavía no se registran. Desde aquí administrador y auxiliar las digitalizan (abre
 * «Nuevo recibo» con el número); también se reimprimen o se anulan con motivo. El asesor ve las suyas; quien ve todas las
 * ventas, todas. Las de más de 3 días se marcan para que no se olviden.
 */
export default function RecibosImpresos({
  hojas, usuarioId, puedeCrear, puedeDigitalizar, puedeEditar, imprimiendo, onImprimirNueva, onReimprimir, onDigitalizar, onCambio, onClose,
}) {
  const [anulando, setAnulando] = useState(null); // { numero, motivo }
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const anular = async () => {
    setEnviando(true);
    setError('');
    try {
      await API.put(`/recibos-caja/impresos/${anulando.numero}/anular/`, { motivo: anulando.motivo.trim() });
      setAnulando(null);
      onCambio?.();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo anular el recibo impreso.'));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Recibos impresos por digitalizar" size="md" className="rci-lista-modal"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        {puedeCrear && <Button icon={FaPrint} onClick={onImprimirNueva} loading={imprimiendo}>Imprimir recibo nuevo</Button>}
      </>}>
      <p className="rci-lista__nota">
        Hojas con número que se imprimieron para llenar a mano. Digitalízalas con su número cuando recibas el pago,
        o anúlalas si no se usaron.
      </p>
      {error && <p className="rci-lista__error" role="alert">{error}</p>}
      {hojas.length === 0 ? (
        <p className="rci-lista__vacio">No hay recibos impresos pendientes.</p>
      ) : (
        <ul className="rci-lista">
          {hojas.map(h => {
            const dias = diasDesde(h.creado_en);
            const propia = h.usuario === usuarioId;
            const enAnulacion = anulando?.numero === h.numero;
            return (
              <li key={h.numero} className="rci-lista__fila">
                <div className="rci-lista__datos">
                  <strong>No. {h.numero}</strong>
                  <span>{propia ? 'Tuyo' : h.usuario_nombre} · {fechaCorta(h.creado_en)}</span>
                  {dias >= DIAS_AVISO && <span className="rci-lista__vieja">Hace {dias} días</span>}
                </div>
                <div className="rci-lista__acciones">
                  {puedeDigitalizar && <Button size="sm" icon={FaKeyboard} onClick={() => onDigitalizar(h)}>Digitalizar</Button>}
                  <Button size="sm" variant="secondary" icon={FaPrint} onClick={() => onReimprimir(h)} title="Volver a imprimir la misma hoja">Reimprimir</Button>
                  {(propia || puedeEditar) && !enAnulacion && (
                    <Button size="sm" variant="ghost" icon={FaBan} onClick={() => setAnulando({ numero: h.numero, motivo: '' })}
                      aria-label={`Anular el recibo impreso ${h.numero}`} title="Anular: la hoja no se usará" />
                  )}
                </div>
                {enAnulacion && (
                  <div className="rci-lista__anular">
                    <input className="lottus-input" autoFocus value={anulando.motivo} placeholder="Motivo (p. ej. la hoja se dañó)"
                      aria-label={`Motivo para anular el recibo impreso ${h.numero}`}
                      onChange={e => setAnulando({ numero: h.numero, motivo: e.target.value })}
                      onKeyDown={e => { if (e.key === 'Enter' && anulando.motivo.trim()) anular(); }} />
                    <Button size="sm" variant="secondary" onClick={() => setAnulando(null)} disabled={enviando}>Volver</Button>
                    <Button size="sm" variant="danger" onClick={anular} loading={enviando} disabled={!anulando.motivo.trim()}>Anular</Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

RecibosImpresos.propTypes = {
  hojas: PropTypes.arrayOf(PropTypes.shape({
    numero: PropTypes.number.isRequired,
    usuario: PropTypes.number,
    usuario_nombre: PropTypes.string,
    creado_en: PropTypes.string,
  })).isRequired,
  usuarioId: PropTypes.number,
  puedeCrear: PropTypes.bool,
  puedeDigitalizar: PropTypes.bool,
  puedeEditar: PropTypes.bool,
  imprimiendo: PropTypes.bool,
  onImprimirNueva: PropTypes.func,
  onReimprimir: PropTypes.func.isRequired,
  onDigitalizar: PropTypes.func.isRequired,
  onCambio: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};
