import React, { useEffect, useRef, useState } from 'react';
import { FaCheckCircle, FaDesktop, FaExclamationTriangle, FaPrint } from 'react-icons/fa';
import { Button, Modal } from '../ui';
import {
  cargarImpresoras, consultarTrabajo, destinoGuardado, enviarTrabajo, guardarDestino, impresorasEnCache,
} from './impresoras';
import './BotonImprimir.css';

const EN_CURSO = ['pendiente', 'procesando', 'enviado'];
const SEGUIR_MS = 120000;
const SIN_IMPRESORA = 'La computadora de la oficina está conectada, pero no encuentra la impresora: revisa que esté encendida y en la misma red que esa computadora.';

const haceCuanto = iso => {
  if (!iso) return 'sin conexión reciente';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `última conexión hace ${Math.max(min, 1)} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `última conexión hace ${h} h` : 'sin conexión reciente';
};

const estadoOficina = i => {
  if (!i.en_linea) return { texto: `Computadora de la oficina apagada o desconectada · ${haceCuanto(i.ultima_conexion)}`, ok: false };
  if (i.impresora_encontrada === false) return { texto: 'La computadora de la oficina no encuentra la impresora', ok: false };
  return { texto: 'Lista para imprimir', ok: true };
};

/**
 * Botón «Imprimir» de toda la plataforma (2026-10-24). (2026-11-18) Un solo botón que
 * siempre pregunta dónde imprimir y hace lo que la persona elija:
 *  - En esta computadora: abre el diálogo de impresión del navegador (imprimirLocal).
 *  - En la oficina: el documento va por el servidor a la computadora de la oficina, que
 *    lo imprime en la Ricoh, y aquí se sigue hasta «Impreso».
 * Todo sale en hoja carta (lo fija el @page de cada documento). En la oficina sale
 * siempre a doble cara (lo fija el servidor); en esta computadora la doble cara se marca
 * en el diálogo del navegador, que la recuerda para la próxima vez.
 *
 * documento: () => HTML completo, el mismo que se imprime en el navegador.
 * paginas: hojas del documento, si se conocen (para recordar la doble cara aquí).
 * (2026-12-05) Para un documento que arma el servidor (p. ej. el anexo a compra, en PDF):
 *  enviarOficina: ({ impresora }) => trabajo creado, en lugar de mandar el HTML;
 *  copiasOficina: copias fijas (no se pregunta cuántas).
 */
export default function BotonImprimir({ documento, titulo, imprimirLocal, paginas, enviarOficina, copiasOficina, disabled, children = 'Imprimir', variant = 'primary', ...rest }) {
  const [abierto, setAbierto] = useState(false);

  useEffect(() => { cargarImpresoras(); }, []);

  return (
    <>
      <Button variant={variant} icon={FaPrint} onClick={() => setAbierto(true)} disabled={disabled} {...rest}>{children}</Button>
      {abierto && (
        <MenuImpresion
          titulo={titulo}
          documento={documento}
          imprimirLocal={imprimirLocal}
          paginas={paginas}
          enviarOficina={enviarOficina}
          copiasOficina={copiasOficina}
          onClose={() => setAbierto(false)}
        />
      )}
    </>
  );
}

function MenuImpresion({ titulo, documento, imprimirLocal, paginas, enviarOficina, copiasOficina, onClose }) {
  const [impresoras, setImpresoras] = useState(impresorasEnCache); // null = buscando
  const [copias, setCopias] = useState(String(copiasOficina || 1));
  const [enviando, setEnviando] = useState(null);
  const [error, setError] = useState('');
  const [trabajo, setTrabajo] = useState(null);
  const vivo = useRef(true);
  const [ultimo] = useState(destinoGuardado);

  useEffect(() => {
    vivo.current = true;
    cargarImpresoras({ forzar: true }).then(lista => vivo.current && setImpresoras(lista));
    return () => { vivo.current = false; };
  }, []);

  // Seguimiento del trabajo enviado hasta que se imprime (o falla), máximo dos minutos.
  useEffect(() => {
    if (!trabajo || !EN_CURSO.includes(trabajo.estado) || trabajo.sinSeguir) return undefined;
    const t = setTimeout(() => {
      consultarTrabajo(trabajo.id)
        .then(d => vivo.current && setTrabajo(prev => ({ ...prev, ...d, sinSeguir: Date.now() - prev.desde > SEGUIR_MS })))
        .catch(() => vivo.current && setTrabajo(prev => ({ ...prev, sinSeguir: true })));
    }, 3000);
    return () => clearTimeout(t);
  }, [trabajo]);

  const nCopias = Number(copias);
  const copiasValidas = Number.isInteger(nCopias) && nCopias >= 1 && nCopias <= 10;

  const imprimirAqui = () => {
    guardarDestino('local');
    onClose();
    setTimeout(imprimirLocal, 0);
  };

  const enviar = async impresora => {
    if (!copiasValidas || enviando) return;
    guardarDestino(impresora.id);
    setEnviando(impresora.id);
    setError('');
    try {
      const d = enviarOficina ? await enviarOficina({ impresora: impresora.id })
        : await enviarTrabajo({ impresora: impresora.id, titulo, html: documento(), copias: nCopias });
      if (vivo.current) setTrabajo({ ...d, desde: Date.now() });
    } catch (e) {
      if (vivo.current) setError(e?.response?.data?.error || 'No se pudo enviar el documento a la oficina. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      if (vivo.current) setEnviando(null);
    }
  };

  if (trabajo) {
    const impresora = (impresoras || []).find(i => i.id === trabajo.impresora);
    const enCurso = EN_CURSO.includes(trabajo.estado);
    const sinSeguir = enCurso && trabajo.sinSeguir;
    return (
      <Modal open onClose={onClose} title="Impresión en la oficina" size="sm" className="bi-modal"
        footer={<>
          {(trabajo.estado === 'error' || sinSeguir) && <Button variant="secondary" icon={FaDesktop} onClick={imprimirAqui}>Imprimir en esta computadora</Button>}
          <Button variant={enCurso ? 'secondary' : 'primary'} onClick={onClose}>{enCurso ? 'Cerrar (sigue en cola)' : 'Listo'}</Button>
        </>}>
        <div className={`bi-estado bi-estado--${trabajo.estado}`} role="status" aria-live="polite">
          {trabajo.estado === 'impreso' ? <FaCheckCircle aria-hidden /> : trabajo.estado === 'error' || sinSeguir ? <FaExclamationTriangle aria-hidden /> : <span className="bi-girando" aria-hidden />}
          <div>
            <strong>{trabajo.estado_nombre}</strong>
            <p>
              {trabajo.titulo} · {trabajo.copias} {trabajo.copias === 1 ? 'copia' : 'copias'} en {impresora?.nombre || 'la impresora'}
              {impresora?.ubicacion ? ` (${impresora.ubicacion})` : ''} · carta, doble cara.
            </p>
            {trabajo.detalle && <p className="bi-detalle">{trabajo.detalle}</p>}
            {enCurso && impresora?.en_linea && impresora?.impresora_encontrada === false && <p className="bi-detalle">{SIN_IMPRESORA}</p>}
            {trabajo.estado === 'pendiente' && !trabajo.en_linea && (
              <p className="bi-detalle">La computadora de la oficina está apagada o desconectada: se imprimirá cuando se conecte (hasta 12 horas). Si lo necesitas ya, imprímelo en esta computadora.</p>
            )}
            {sinSeguir && <p className="bi-detalle">Lleva más de 2 minutos sin imprimirse y la impresora no ha confirmado. Revisa la impresora de la oficina antes de volver a enviarlo, para que no salga doble.</p>}
          </div>
        </div>
      </Modal>
    );
  }

  const foco = destino => (String(ultimo) === String(destino) ? { 'data-autofocus': '' } : {});

  return (
    <Modal open onClose={onClose} title="¿Dónde imprimir?" size="sm" className="bi-modal"
      footer={<Button variant="secondary" onClick={onClose}>Cancelar</Button>}>
      <p className="bi-documento">{titulo} · hoja carta{paginas > 1 ? ` · ${paginas} páginas` : ''}{copiasOficina > 1 ? ` · ${copiasOficina} copias` : ''}</p>
      <div className="bi-opciones">
        <button type="button" className="bi-opcion" onClick={imprimirAqui} disabled={!!enviando} {...foco('local')}>
          <FaDesktop className="bi-opcion__icono" aria-hidden />
          <span>
            <strong>En esta computadora</strong>
            <small>Abre el diálogo de impresión de este navegador.</small>
            {paginas > 1 && <small className="bi-nota">Para que salga por ambas caras, en el diálogo marca «Imprimir en ambas caras» (el navegador lo recuerda).</small>}
          </span>
        </button>

        {impresoras === null && (
          <div className="bi-opcion is-inactiva" role="status">
            <span className="bi-girando bi-opcion__icono" aria-hidden />
            <span><strong>En la oficina</strong><small>Buscando la impresora de la oficina…</small></span>
          </div>
        )}
        {impresoras?.length === 0 && (
          <div className="bi-opcion is-inactiva">
            <FaPrint className="bi-opcion__icono" aria-hidden />
            <span>
              <strong>En la oficina</strong>
              <small>Todavía no hay una computadora de la oficina conectada a la plataforma.</small>
            </span>
          </div>
        )}
        {impresoras?.map(i => {
          const estado = estadoOficina(i);
          return (
            <button key={i.id} type="button" className="bi-opcion" onClick={() => enviar(i)} disabled={!!enviando || !copiasValidas} {...foco(i.id)}>
              {enviando === i.id ? <span className="bi-girando bi-opcion__icono" aria-hidden /> : <FaPrint className="bi-opcion__icono" aria-hidden />}
              <span>
                <strong>En la oficina · {i.nombre}</strong>
                <small>{i.ubicacion ? `${i.ubicacion} · ` : ''}hoja carta, doble cara</small>
                <span className={`bi-conexion${estado.ok ? ' is-en-linea' : ''}`}>{estado.texto}</span>
              </span>
            </button>
          );
        })}
      </div>

      {impresoras?.length > 0 && !copiasOficina && (
        <div className="bi-copias">
          <label htmlFor="bi-copias">Copias en la oficina</label>
          <input id="bi-copias" type="text" inputMode="numeric" value={copias} maxLength={2}
            onChange={e => setCopias(e.target.value.replace(/\D/g, ''))} aria-invalid={!copiasValidas} />
          {!copiasValidas && <span className="bi-detalle">De 1 a 10.</span>}
        </div>
      )}
      {error && <p className="bi-error" role="alert">{error}</p>}
    </Modal>
  );
}
