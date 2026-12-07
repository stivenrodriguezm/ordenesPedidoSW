import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Modal } from '../ui';
import BotonImprimir from '../impresion/BotonImprimir';
import { documentoReciboImpreso, fechaCorta, tituloReciboImpreso } from './reciboImpresoDocumento';
import './RecibosImpresos.css';

// Hoja carta a 96 px por pulgada.
const HOJA_ANCHO = 816;
const HOJA_ALTO = 1056;

/**
 * Recibo de caja para llenar a mano (2026-12-07): vista previa de la hoja (el mismo documento
 * que sale en papel) y el botón Imprimir de siempre (aquí o en la Ricoh de la oficina).
 * Sirve justo al pedir el número y para reimprimir una hoja que sigue por digitalizar.
 */
export default function ReciboImpresoModal({ hoja, nueva = false, onClose }) {
  const frameRef = useRef(null);
  const visorRef = useRef(null);
  const [lista, setLista] = useState(false);
  const [ancho, setAncho] = useState(0);
  const html = useMemo(() => documentoReciboImpreso(hoja), [hoja]);

  useEffect(() => {
    const el = visorRef.current;
    if (!el) return undefined;
    setAncho(Math.max(el.clientWidth - 24, 0)); // sin el relleno del visor
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setAncho(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Espera la fuente del logo (si tarda, sigue igual) antes de mostrar e imprimir.
  const alCargar = useCallback(() => {
    const doc = frameRef.current?.contentDocument;
    Promise.race([doc?.fonts ? doc.fonts.ready : Promise.resolve(), new Promise(r => setTimeout(r, 900))])
      .then(() => setLista(true));
  }, []);

  const imprimirAqui = () => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  };

  // La hoja entera (original y copia) a la vista: cabe a lo ancho y en el 55 % del alto de la ventana.
  const escala = ancho ? Math.min(ancho / HOJA_ANCHO, (window.innerHeight * 0.55) / HOJA_ALTO, 1) : 0;

  return (
    <Modal open onClose={onClose} title={tituloReciboImpreso(hoja)} size="lg" className="rci-modal"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        <BotonImprimir documento={() => html} titulo={tituloReciboImpreso(hoja)} imprimirLocal={imprimirAqui} disabled={!lista} />
      </>}>
      <p className="rci-modal__nota">
        {nueva ? <strong>Número asignado a tu nombre. </strong> : null}
        Hoja carta con el original para el cliente y la copia para Lottus. Llénala a mano y, al terminar,
        digitalízala en «Nuevo recibo» con el No. {hoja.numero}.
        <span className="rci-modal__meta">{hoja.usuario_nombre} · {fechaCorta(hoja.creado_en)}</span>
      </p>
      <div className="rci-modal__visor" ref={visorRef}>
        <div className={`rci-modal__hoja${lista && escala ? '' : ' is-cargando'}`} style={{ width: HOJA_ANCHO * escala, height: HOJA_ALTO * escala }}>
          <iframe ref={frameRef} title="Vista previa del recibo" srcDoc={html} onLoad={alCargar} tabIndex={-1}
            style={{ width: HOJA_ANCHO, height: HOJA_ALTO, transform: `scale(${escala || 1})` }} />
        </div>
      </div>
    </Modal>
  );
}

ReciboImpresoModal.propTypes = {
  hoja: PropTypes.shape({
    numero: PropTypes.number.isRequired,
    usuario_nombre: PropTypes.string,
    usuario_telefono: PropTypes.string,
    creado_en: PropTypes.string,
  }).isRequired,
  nueva: PropTypes.bool,
  onClose: PropTypes.func.isRequired,
};
