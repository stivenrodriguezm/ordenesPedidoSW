import React, { useEffect, useState } from 'react';
import { FaSearch } from 'react-icons/fa';
import API from '../../services/api';
import { deExhibicion } from './faltantes';

/*
 * Exhibición vendida (2026-12-03). Un producto se pide al proveedor o «sale de exhibición»: se
 * marcan las piezas de la sala que se lleva el cliente (no se piden; si la cantidad es mayor, el
 * resto sí) y se dice si la sala se repone: no, sí (igual o en otra tela o color, con una orden de
 * exhibición desde «Preparar pedido») o más adelante. La pieza sigue en la sala hasta su remisión.
 */
const REPOSICION = [['no', 'No'], ['pedir', 'Sí, pedir otra'], ['despues', 'Más adelante']];
// La pieza ya va en una remisión (o se entregó): no se puede soltar desde la venta.
const EN_ENTREGA = ['por_despachar', 'despachado', 'entregado', 'devuelto_proveedor'];
const detalle = (u) => [u.subcategoria_nombre, u.variacion, u.tela].filter(Boolean).join(' · ');

export default function Exhibicion({ ventaId, linea, n, cambiar, faltas = {} }) {
    const elegidas = linea.exhibicion || [];
    const activa = elegidas.length > 0 || Boolean(linea._exhibicion);
    const cant = Number(linea.cantidad) || 1;
    const [q, setQ] = useState('');
    const [lista, setLista] = useState({ cargando: false, unidades: [], error: '' });
    useEffect(() => {
        if (!activa) return undefined;
        const c = new AbortController();
        const busqueda = q.trim();
        const t = setTimeout(() => {
            setLista(x => ({ ...x, cargando: true, error: '' }));
            API.get(`/ventas/${ventaId}/productos/exhibicion/`, { params: busqueda ? { q: busqueda } : { referencia: linea.referencia || undefined }, signal: c.signal })
                .then(r => setLista({ cargando: false, unidades: r.data.results || [], error: '' }))
                .catch(() => { if (!c.signal.aborted) setLista({ cargando: false, unidades: [], error: 'No se pudieron cargar las piezas de exhibición.' }); });
        }, busqueda ? 250 : 0);
        return () => { clearTimeout(t); c.abort(); };
    }, [activa, q, linea.referencia, ventaId]);

    const elegir = (exhibicion) => cambiar({ exhibicion, ...(exhibicion.length ? {} : { reposicion: '', reposicion_texto: '' }) });
    const marcadas = new Set(elegidas.map(u => u.id));
    const opciones = [...elegidas, ...lista.unidades.filter(u => !marcadas.has(u.id))];
    const lleno = elegidas.length >= cant;
    const resto = cant - deExhibicion(linea);
    const telaVendida = elegidas.find(u => u.tela)?.tela;

    return (
        <div className="pv-exh">
            <div className="pv-pregunta">
                <div className="pv-segmento" role="radiogroup" aria-label={`De dónde sale el producto ${n}`}>
                    <button type="button" role="radio" aria-checked={!activa} className={!activa ? 'is-activo' : ''}
                        disabled={elegidas.some(u => EN_ENTREGA.includes(u.disponibilidad))}
                        onClick={() => cambiar({ exhibicion: [], _exhibicion: false, reposicion: '', reposicion_texto: '' })}>Se pide al proveedor</button>
                    <button type="button" role="radio" aria-checked={activa} className={activa ? 'is-activo' : ''}
                        onClick={() => cambiar({ _exhibicion: true })}>Se vende la de exhibición</button>
                </div>
            </div>
            {activa && <>
                <div className={`pv-exh__piezas${faltas.exhibicion ? ' is-falta' : ''}`}>
                    <span className="pv-exh__titulo">{cant > 1 ? `Piezas de la sala que se lleva el cliente (hasta ${cant})` : 'Pieza de la sala que se lleva el cliente'}</span>
                    {opciones.length > 0 && (
                        <ul className="pv-exh__lista" aria-label={`Piezas de exhibición del producto ${n}`}>
                            {opciones.map(u => {
                                const marcada = marcadas.has(u.id);
                                const fija = marcada && EN_ENTREGA.includes(u.disponibilidad);
                                return (
                                    <li key={u.id}>
                                        <label className={`pv-exh__pieza${marcada ? ' is-elegida' : ''}`} title={fija ? 'Ya va en una remisión' : undefined}>
                                            <input type="checkbox" checked={marcada} disabled={fija || (!marcada && lleno)}
                                                aria-label={`Pieza ${u.id} ${u.referencia_nombre}`}
                                                onChange={() => elegir(marcada ? elegidas.filter(x => x.id !== u.id) : [...elegidas, u])} />
                                            <span className="pv-exh__codigo">{u.id}</span>
                                            <span className="pv-exh__datos">
                                                <strong>{u.referencia_nombre || 'Sin referencia'}</strong>
                                                {detalle(u) && <small>{detalle(u)}</small>}
                                            </span>
                                            {u.zona_nombre && <span className="pv-exh__zona">{u.zona_nombre}</span>}
                                        </label>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {lista.error ? <small className="pv-aviso" role="alert">{lista.error}</small>
                        : lista.cargando ? <small className="pv-muted">Buscando piezas de exhibición…</small>
                        : !opciones.length && <small className="pv-muted">{q.trim() ? 'Ninguna pieza libre en exhibición coincide.' : 'No hay piezas libres en exhibición de esta referencia: búscala por su código.'}</small>}
                    <label className="pv-exh__buscar">
                        <FaSearch aria-hidden="true" />
                        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar otra pieza por código o referencia" aria-label={`Buscar pieza de exhibición del producto ${n}`} />
                    </label>
                    {faltas.exhibicion && <small className="pv-falta-msg">{String(faltas.exhibicion)}</small>}
                </div>
                {elegidas.length > 0 && resto > 0 && (
                    <p className="pv-exh__resto">{elegidas.length} de {cant} sale{elegidas.length === 1 ? '' : 'n'} de exhibición; {resto === 1 ? 'la otra se pide' : `las otras ${resto} se piden`} al proveedor.</p>
                )}
                {elegidas.length > 0 && (
                    <div className={`pv-exh__reponer${faltas.reposicion ? ' is-pendiente' : ''}`}>
                        <span className="pv-exh__titulo">¿Se repone la exhibición?</span>
                        <div className="pv-segmento" role="radiogroup" aria-label={`Reposición de la exhibición del producto ${n}`}>
                            {REPOSICION.map(([v, t]) => (
                                <button type="button" key={v} role="radio" aria-checked={linea.reposicion === v} className={linea.reposicion === v ? 'is-activo' : ''}
                                    onClick={() => cambiar({ reposicion: v, ...(v === 'no' ? { reposicion_texto: '' } : {}) })}>{t}</button>
                            ))}
                        </div>
                        {faltas.reposicion && <small className="pv-pendiente-msg">{String(faltas.reposicion)}</small>}
                        {(linea.reposicion === 'pedir' || linea.reposicion === 'despues') && (
                            <label className="pv-campo pv-exh__nueva"><span>Tela y color de la nueva <em className="pv-opcional">opcional</em></span>
                                <input value={linea.reposicion_texto || ''} maxLength={500} aria-label={`Tela y color de la reposición del producto ${n}`}
                                    placeholder={`Vacío = igual a la vendida${telaVendida ? ` (${telaVendida})` : ''}`}
                                    onChange={e => cambiar({ reposicion_texto: e.target.value })} />
                            </label>
                        )}
                        {linea.reposicion === 'pedir' && (
                            <small className="pv-muted">{linea.reposicion_op ? `Ya se pidió en la OP ${linea.reposicion_op}.` : 'Al guardar, pídela en «Preparar pedido»: va en una orden de exhibición.'}</small>
                        )}
                    </div>
                )}
            </>}
        </div>
    );
}
