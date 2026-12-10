import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Modal } from '../ui';
import BotonImprimir from '../impresion/BotonImprimir';
import { enviarTrabajo } from '../impresion/impresoras';
import { mensajeDeError } from '../../services/errores';
import { documentoReciboImpreso, fechaCorta, tituloReciboImpreso } from './reciboImpresoDocumento';
import './RecibosImpresos.css';

// Hoja carta a 96 px por pulgada.
const HOJA_ANCHO = 816;
const HOJA_ALTO = 1056;

/**
 * Recibo de caja para llenar a mano (2026-12-07): vista previa de la hoja (el mismo documento
 * que sale en papel) y el botón Imprimir de siempre (aquí o en la Ricoh de la oficina).
 * (2026-12-10) Una hoja nueva llega sin número y con `asignar`: el número se pide al servidor
 * solo al imprimir, una vez; después se imprime y reimprime ese mismo. Si se cierra sin
 * imprimir, no se gasta ningún número. Sin `asignar`, reimprime una hoja que ya lo tiene.
 */
export default function ReciboImpresoModal({ hoja: hojaInicial, asignar, onClose }) {
  const frameRef = useRef(null);
  const visorRef = useRef(null);
  const hojaRef = useRef(hojaInicial);
  const imprimirAlCargar = useRef(false);
  const [hoja, setHoja] = useState(hojaInicial);
  const [lista, setLista] = useState(false);
  const [asignando, setAsignando] = useState(false);
  const [error, setError] = useState('');
  const [ancho, setAncho] = useState(0);
  const html = useMemo(() => documentoReciboImpreso(hoja), [hoja]);
  const nueva = Boolean(asignar);

  useEffect(() => {
    const el = visorRef.current;
    if (!el) return undefined;
    setAncho(Math.max(el.clientWidth - 24, 0)); // sin el relleno del visor
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => setAncho(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const imprimirHoja = useCallback(() => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  }, []);

  // Espera la fuente del logo (si tarda, sigue igual) antes de mostrar e imprimir. Si se acaba de
  // asignar el número, la hoja vuelve a cargar con él y se imprime entonces.
  const alCargar = useCallback(() => {
    const doc = frameRef.current?.contentDocument;
    Promise.race([doc?.fonts ? doc.fonts.ready : Promise.resolve(), new Promise(r => setTimeout(r, 900))])
      .then(() => {
        setLista(true);
        if (imprimirAlCargar.current) {
          imprimirAlCargar.current = false;
          imprimirHoja();
        }
      });
  }, [imprimirHoja]);

  const numerar = async () => {
    if (hojaRef.current.numero) return hojaRef.current;
    setAsignando(true);
    setError('');
    try {
      const conNumero = await asignar();
      hojaRef.current = conNumero;
      setLista(false);
      setHoja(conNumero);
      return conNumero;
    } finally {
      setAsignando(false);
    }
  };

  const imprimirAqui = async () => {
    const yaTenia = Boolean(hojaRef.current.numero);
    try {
      await numerar();
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo asignar el número del recibo. Intenta de nuevo.'));
      return;
    }
    if (yaTenia) imprimirHoja();
    else imprimirAlCargar.current = true;
  };

  // Una sola copia: dos hojas con el mismo número serían dos recibos iguales.
  const enviarOficina = async ({ impresora }) => {
    const h = await numerar();
    return enviarTrabajo({ impresora, titulo: tituloReciboImpreso(h), html: documentoReciboImpreso(h), copias: 1 });
  };

  // La hoja entera (original y copia) a la vista: cabe a lo ancho y en el 55 % del alto de la ventana.
  const escala = ancho ? Math.min(ancho / HOJA_ANCHO, (window.innerHeight * 0.55) / HOJA_ALTO, 1) : 0;

  return (
    <Modal open onClose={onClose} title={tituloReciboImpreso(hoja)} size="lg" className="rci-modal"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cerrar</Button>
        <BotonImprimir documento={() => html} titulo={tituloReciboImpreso(hoja)} imprimirLocal={imprimirAqui}
          enviarOficina={enviarOficina} copiasOficina={1} disabled={!lista || asignando} loading={asignando} />
      </>}>
      <p className="rci-modal__nota">
        {!hoja.numero
          ? <><strong>El número se asigna al imprimir, a tu nombre. </strong>Si cierras sin imprimir, no se usa ninguno. </>
          : nueva ? <strong>No. {hoja.numero} asignado a tu nombre. </strong> : null}
        Hoja carta con el original para el cliente y la copia para Lottus. Llénala a mano y, al terminar,
        digitalízala en «Nuevo recibo» con {hoja.numero ? `el No. ${hoja.numero}` : 'su número'}.
        <span className="rci-modal__meta">{hoja.usuario_nombre} · {fechaCorta(hoja.creado_en)}</span>
      </p>
      {error && <p className="ds-error-box" role="alert">{error}</p>}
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
    numero: PropTypes.number,
    usuario_nombre: PropTypes.string,
    usuario_telefono: PropTypes.string,
    creado_en: PropTypes.string,
  }).isRequired,
  asignar: PropTypes.func,
  onClose: PropTypes.func.isRequired,
};
