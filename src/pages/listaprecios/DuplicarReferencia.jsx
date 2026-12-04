import React, { useContext, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FaCheck, FaInfoCircle, FaShieldAlt } from 'react-icons/fa';
import { AppContext } from '../../AppContext';
import API from '../../services/api';
import { mensajeDeError } from '../../services/errores';
import { normalizarBusqueda } from '../../utils/consultaPrecios';
import { Button, Modal } from '../../components/ui';
import './DuplicarReferencia.css';

/** Duplicar una referencia (2026-12-03), p. ej. para pasarla a otro proveedor: la copia trae sus
 *  categorías, subcategorías y lista de precios idéntica (costos y publicación incluidos); la original
 *  y lo ya pedido, facturado o vendido con su proveedor no cambian.
 *  `referencias`: las que se pueden copiar ({ id, nombre, proveedor, proveedor_nombre }). */
export default function DuplicarReferencia({ referencias, onClose, onDuplicada, notify }) {
  const client = useQueryClient();
  const { proveedores = [], fetchProveedores } = useContext(AppContext) || {};
  useEffect(() => { if (!proveedores.length) fetchProveedores?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // De varios proveedores se propone la más completa (más costos confirmados; si empatan, la más antigua).
  const [origenId, setOrigenId] = useState(() => {
    const costos = (r) => (r.linea?.variantes || []).filter(v => v.costo_confirmado).length;
    return [...referencias].sort((a, b) => costos(b) - costos(a) || a.id - b.id)[0]?.id;
  });
  const origen = referencias.find(r => r.id === origenId) || referencias[0];
  const [proveedor, setProveedor] = useState('');
  const [nombre, setNombre] = useState(origen?.nombre || '');
  const [error, setError] = useState('');
  const resumen = useQuery({
    queryKey: ['referencia-duplicar', origen?.id],
    queryFn: ({ signal }) => API.get(`/referencias/${origen.id}/duplicar/`, { signal }).then(r => r.data),
    enabled: !!origen,
  });
  const elegido = proveedores.find(p => String(p.id) === String(proveedor));
  const nuevoProveedor = elegido?.nombre_empresa || 'el nuevo proveedor';
  const mismoNombre = normalizarBusqueda(nombre).trim().replace(/\s+/g, ' ') === normalizarBusqueda(origen?.nombre || '').trim().replace(/\s+/g, ' ');
  const datos = resumen.data;
  const agrupaciones = mismoNombre ? datos?.agrupaciones || [] : [];
  const subcategorias = datos ? datos.subcategorias - agrupaciones.length : 0;
  const fichas = datos?.copia_precios ? datos.fichas - agrupaciones.length : 0;

  const duplicar = useMutation({
    mutationFn: () => API.post(`/referencias/${origen.id}/duplicar/`, { proveedor: Number(proveedor), nombre: nombre.trim() }).then(r => r.data),
    onSuccess: async (r) => {
      await Promise.all(['referencias', 'lp-referencias', 'listaprecios-catalogo', 'suministros-subcategorias', 'productos-all']
        .map(k => client.invalidateQueries({ queryKey: [k] })));
      const ref = r.referencia;
      const partes = [`«${ref.nombre}» de ${nuevoProveedor} quedó creada con ${r.subcategorias} ${r.subcategorias === 1 ? 'subcategoría' : 'subcategorías'}`];
      if (r.fichas) partes.push(`y la misma lista de precios, con sus costos y publicación. ${origen.nombre} de ${origen.proveedor_nombre} sigue publicada: si ya no se vende, quítale la publicación en Administrar lista`);
      notify?.(`${partes.join(' ')}.${r.avisos?.length ? ` ${r.avisos.join(' ')}` : ''}`, r.avisos?.length ? 'warning' : 'success');
      onDuplicada?.(ref);
    },
    onError: (e) => setError(mensajeDeError(e, 'No se pudo duplicar la referencia. Revisa los datos.')),
  });
  const enviar = (e) => {
    e.preventDefault(); setError('');
    if (!proveedor) { setError('Elige el proveedor de la copia.'); return; }
    if (!nombre.trim()) { setError('Escribe el nombre de la copia.'); return; }
    duplicar.mutate();
  };
  const ordenados = [...proveedores].sort((a, b) => (a.nombre_empresa || '').localeCompare(b.nombre_empresa || '', 'es'));

  return (
    <Modal open title="Duplicar referencia" size="md" className="lp-duplicar" onClose={onClose} hayCambios={!!proveedor}
      footer={<><Button variant="secondary" onClick={onClose} disabled={duplicar.isPending}>Cancelar</Button>
        <Button type="submit" form="lp-duplicar-ref" loading={duplicar.isPending}>Duplicar</Button></>}>
      <form id="lp-duplicar-ref" onSubmit={enviar} noValidate>
        <p className="lp-duplicar__intro">Crea una copia de <strong>{origen?.nombre}</strong> para otro proveedor (o con otro nombre), con todo lo que ya tiene definido.</p>
        {referencias.length > 1 && <label className="lp-duplicar__campo">Copiar la de
          <select className="ds-input" value={origen?.id} onChange={(e) => { setOrigenId(Number(e.target.value)); setError(''); }}>
            {referencias.map(r => <option key={r.id} value={r.id}>{r.proveedor_nombre}</option>)}
          </select></label>}
        <div className="lp-duplicar__fila">
          <label className="lp-duplicar__campo">Proveedor de la copia
            <select className="ds-input" value={proveedor} autoFocus onChange={(e) => { setProveedor(e.target.value); setError(''); }}>
              <option value="">Seleccionar…</option>
              {ordenados.map(p => <option key={p.id} value={p.id}>{p.nombre_empresa}</option>)}
            </select></label>
          <label className="lp-duplicar__campo">Nombre
            <input className="ds-input" value={nombre} maxLength={255} onChange={(e) => { setNombre(e.target.value); setError(''); }} /></label>
        </div>

        <section className="lp-duplicar__copia" aria-label="Qué se copia">
          <span className="lp-duplicar__titulo">Se copia</span>
          {resumen.isPending ? <p className="lp-duplicar__muted" role="status">Revisando la referencia…</p>
            : resumen.isError ? <p className="lp-duplicar__muted">Categorías, subcategorías y lista de precios.</p>
              : <ul>
                <li><FaCheck aria-hidden="true" /><span>Sus categorías y {subcategorias === 1 ? 'su subcategoría' : `sus ${subcategorias} subcategorías`}, en el mismo orden.</span></li>
                {fichas > 0 && <li><FaCheck aria-hidden="true" /><span>Su lista de precios <b>igual</b>: costos, consumos de tela, cargos, opcionales y lo publicado. Si {nuevoProveedor} cobra distinto, cambias el costo después.</span></li>}
                {agrupaciones.length > 0 && <li className="lp-duplicar__nota"><FaInfoCircle aria-hidden="true" /><span>{agrupaciones.length === 1 ? `La agrupación «${agrupaciones[0]}» no se copia: es` : `Las agrupaciones ${agrupaciones.map(a => `«${a}»`).join(', ')} no se copian: son`} de toda la referencia. Después cambia sus piezas a las de {nuevoProveedor}.</span></li>}
              </ul>}
        </section>
        <p className="lp-duplicar__seguro"><FaShieldAlt aria-hidden="true" />
          <span><strong>{origen?.nombre}</strong> de {origen?.proveedor_nombre} queda igual: sus pedidos, facturas, inventario y ventas no cambian.</span></p>
        {error && <p className="ds-error-box" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
