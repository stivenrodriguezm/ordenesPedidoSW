import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FaTags, FaPlus, FaEdit, FaTrash, FaChevronDown, FaChevronUp, FaImage, FaUpload,
  FaLock, FaCalculator, FaStickyNote, FaPercent, FaStar, FaRegStar, FaLayerGroup,
  FaSearch, FaTimes, FaCouch, FaSwatchbook, FaCopy,
} from 'react-icons/fa';
import {
  getCategorias,
  getMultiplicadores, createMultiplicador, updateMultiplicador, deleteMultiplicador,
  getImpactoMultiplicador, simularMultiplicador, asignarMultiplicadorMasivo,
  getGruposTela, createGrupoTela, updateGrupoTela, deleteGrupoTela, getImpactoGrupoTela, ordenarGruposTela,
  getLineas, getLinea, getReferenciasPrecios, createLinea, updateLinea, deleteLinea,
  sincronizarSubcategorias, updateVariante, deleteVariante,
  createPrecioVariante, updatePrecioVariante, deletePrecioVariante,
  uploadListaPreciosFoto,
} from '../../services/listaPreciosService';
import { PageHeader, Button, Modal, Badge } from '../../components/ui';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { mostrarPesos as formatCOP } from '../../utils/capturaPrecios';
import { normalizarBusqueda } from '../../utils/consultaPrecios';
import invalidarListaPrecios, { actualizarLineaEnCache } from './invalidarListaPrecios';
import AppNotification from '../../components/AppNotification';
import { mensajeDeError } from '../../services/errores';
import CampoPrecio, { ConsumoMaterial } from './CampoPrecio';
import { EspecialesLinea } from './JuegosEspeciales';
import VariantesOrdenables from './VariantesOrdenables';
import AgrupacionVariante from './AgrupacionVariante';
import NuevaAgrupacionModal from './NuevaAgrupacionModal';
import ProveedoresAgrupacion from './ProveedoresAgrupacion';
import ReferenciaUnificada from './ReferenciaUnificada';
import PublicacionSubcategoria from './PublicacionSubcategoria';
import NombreSubcategoria from './NombreSubcategoria';
import CategoriaSubcategoria from './CategoriaSubcategoria';
import AgregarSubcategoria from './AgregarSubcategoria';
import { ordenarSubcategorias } from './disposicionSubcategorias';
import { subcategoriasReferencia } from './subcategoriasReferencia';
import CargosVariante from './CargosVariante';
import NuevaReferencia from './NuevaReferencia';
import DuplicarReferencia from './DuplicarReferencia';
import { usePermissions } from '../../AppContext';
import './ListaPreciosAdminPage.css';
import { agruparReferencias } from './agruparReferencias';

// Secciones, de la más usada a la menos usada (2026-10-15).
const TABS = [
  { id: 'lineas', label: 'Referencias y precios', desc: 'Productos, medidas y costos', icon: FaLayerGroup },
  { id: 'matriz', label: 'Matriz de Grupos', desc: 'Precio por metro o decímetro', icon: FaSwatchbook },
  { id: 'multiplicadores', label: 'Multiplicadores', desc: 'Margen de venta', icon: FaPercent },
];
const CLAVE_PESTANA = 'lp-admin-pestana';
const pestanaGuardada = () => {
  try { const t = sessionStorage.getItem(CLAVE_PESTANA); return TABS.some((x) => x.id === t) ? t : 'lineas'; } catch { return 'lineas'; }
};

// Barra de secciones: un resaltado se desliza hasta la activa; en celular, píldoras deslizables.
function PestanasAdmin({ activa, onCambiar }) {
  const pista = useRef(null);
  const [marca, setMarca] = useState(null);
  useLayoutEffect(() => {
    const medir = () => {
      const b = pista.current?.querySelector(`[data-tab="${activa}"]`);
      if (!b) return;
      setMarca({ x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight });
      const p = pista.current;
      if (p.scrollWidth > p.clientWidth) p.scrollTo?.({ left: b.offsetLeft - 12, behavior: 'smooth' });
    };
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [activa]);
  const teclas = (e) => {
    const i = TABS.findIndex((t) => t.id === activa);
    const salto = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (salto == null) return;
    e.preventDefault();
    const sig = TABS[(i + salto + TABS.length) % TABS.length].id;
    onCambiar(sig);
    pista.current?.querySelector(`[data-tab="${sig}"]`)?.focus();
  };
  return (
    <nav className="lp-pestanas" aria-label="Secciones de la lista de precios">
      <div className="lp-pestanas__pista" role="tablist" ref={pista} onKeyDown={teclas}>
        {marca && <span className="lp-pestanas__marca" aria-hidden="true"
          style={{ width: marca.w, height: marca.h, transform: `translate(${marca.x}px, ${marca.y}px)` }} />}
        {TABS.map(({ id, label, desc, icon: Icono }) => (
          <button key={id} type="button" role="tab" id={`lp-tab-${id}`} data-tab={id} aria-selected={activa === id} aria-controls="lp-admin-panel"
            tabIndex={activa === id ? 0 : -1} className={`lp-pestana${activa === id ? ' is-activa' : ''}`} onClick={() => onCambiar(id)}>
            <span className="lp-pestana__icono"><Icono aria-hidden="true" /></span>
            <span className="lp-pestana__texto"><strong>{label}</strong><small>{desc}</small></span>
          </button>
        ))}
      </div>
    </nav>
  );
}

const fmtMult = (v) => Number(v).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 3 });

// ─── Multiplicadores ────────────────────────────────────────────────────────

function MultiplicadorFormModal({ isOpen, onClose, multiplicador, onSave, isLoading }) {
  const [form, setForm] = useState({ nombre: '', valor: '1.76', es_general: false, orden: 0 });

  useEffect(() => {
    if (multiplicador) {
      setForm({
        nombre: multiplicador.nombre, valor: String(multiplicador.valor),
        es_general: multiplicador.es_general, orden: multiplicador.orden,
      });
    } else {
      setForm({ nombre: '', valor: '1.76', es_general: false, orden: 0 });
    }
  }, [multiplicador, isOpen]);

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={multiplicador ? 'Editar Multiplicador' : 'Nuevo Multiplicador'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="lp-multiplicador-form" loading={isLoading}>
            {multiplicador ? 'Guardar Cambios' : 'Crear Multiplicador'}
          </Button>
        </>
      }
    >
      <form
        id="lp-multiplicador-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({
            id: multiplicador?.id,
            nombre: form.nombre,
            valor: form.valor,
            es_general: form.es_general,
            orden: parseInt(form.orden, 10) || 0,
          });
        }}
      >
        <div className="ds-field">
          <label className="ds-label">Nombre</label>
          <input
            className="ds-input" value={form.nombre}
            onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            placeholder="Ej: General, Promoción, Distribuidor..." required
          />
        </div>
        {multiplicador && (
          <p className="lp-section-hint">Cambiar el valor actualiza la lista de precios; las ventas ya registradas conservan su precio.</p>
        )}
        <div className="ds-field">
          <label className="ds-label">Valor</label>
          <input
            className="ds-input" type="number" step="0.001" value={form.valor}
            onChange={(e) => setForm({ ...form, valor: e.target.value })} required
          />
        </div>
        <div className="ds-field">
          <label className="ds-label">Orden</label>
          <input className="ds-input" type="number" value={form.orden} onChange={(e) => setForm({ ...form, orden: e.target.value })} />
        </div>
        <div className="ds-field lp-checkbox-field">
          <label>
            <input type="checkbox" checked={form.es_general} onChange={(e) => setForm({ ...form, es_general: e.target.checked })} />
            Es el multiplicador general (por defecto para las variantes sin uno asignado)
          </label>
        </div>
        {form.es_general && (
          <p className="ds-field__hint">
            Al marcarlo como general, se desmarcará automáticamente el multiplicador que actualmente lo sea.
          </p>
        )}
      </form>
    </Modal>
  );
}

function AsignarMultiplicadorModal({ isOpen, onClose, multiplicador, notify }) {
  const queryClient = useQueryClient();
  const [scope, setScope] = useState('categoria');
  const [categoriaId, setCategoriaId] = useState('');
  const [lineaId, setLineaId] = useState('');

  const { data: categorias = [] } = useQuery({ queryKey: ['lp-categorias'], queryFn: getCategorias, enabled: isOpen });
  const { data: lineas = [] } = useQuery({ queryKey: ['lp-lineas'], queryFn: () => getLineas(), enabled: isOpen });

  useEffect(() => {
    if (isOpen) { setScope('categoria'); setCategoriaId(''); setLineaId(''); }
  }, [isOpen, multiplicador]);

  const asignarMutation = useMutation({
    mutationFn: (data) => asignarMultiplicadorMasivo(data),
    onSuccess: (data) => {
      invalidarListaPrecios(queryClient);
      queryClient.invalidateQueries({ queryKey: ['lp-multiplicadores'] });
      notify(`Multiplicador aplicado a ${data.actualizadas} variante(s).`, 'success');
      onClose();
    },
    onError: (err) => notify(err.response?.data?.detail || 'Error al aplicar el multiplicador.', 'error'),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = { multiplicador: multiplicador.id };
    if (scope === 'categoria') {
      if (!categoriaId) return notify('Selecciona una categoría.', 'error');
      payload.categoria = categoriaId;
    } else {
      if (!lineaId) return notify('Selecciona una línea.', 'error');
      payload.linea = lineaId;
    }
    asignarMutation.mutate(payload);
  };

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={multiplicador ? `Aplicar "${multiplicador.nombre}" en lote` : 'Aplicar en lote'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="lp-asignar-form" loading={asignarMutation.isPending}>Aplicar</Button>
        </>
      }
    >
      {multiplicador && (
        <form id="lp-asignar-form" onSubmit={handleSubmit}>
          <p className="ds-field__hint">
            Todas las variantes del alcance elegido pasarán a usar el multiplicador <strong>{multiplicador.nombre}</strong> (×{fmtMult(multiplicador.valor)}).
          </p>
          <div className="ds-field">
            <label className="ds-label">Aplicar por</label>
            <select className="ds-input" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="categoria">Categoría (todos sus detalles)</option>
              <option value="linea">Línea de producto (todos sus detalles)</option>
            </select>
          </div>
          {scope === 'categoria' ? (
            <div className="ds-field">
              <label className="ds-label">Categoría</label>
              <select className="ds-input" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} required>
                <option value="">Selecciona...</option>
                {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </div>
          ) : (
            <div className="ds-field">
              <label className="ds-label">Línea de producto</label>
              <select className="ds-input" value={lineaId} onChange={(e) => setLineaId(e.target.value)} required>
                <option value="">Selecciona...</option>
                {lineas.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}
              </select>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}

function MultiplicadoresTab({ notify }) {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [impacto, setImpacto] = useState(null);
  const [simulacion, setSimulacion] = useState(null);
  const [nuevoValorSim, setNuevoValorSim] = useState('');
  const [simulando, setSimulando] = useState(false);
  const [asignando, setAsignando] = useState(null);
  const [eliminando, setEliminando] = useState(null); // { multiplicador, productos, destino }

  const { data: multiplicadores = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['lp-multiplicadores'], queryFn: getMultiplicadores,
  });

  const saveMutation = useMutation({
    mutationFn: ({ id, ...data }) => (id ? updateMultiplicador(id, data) : createMultiplicador(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lp-multiplicadores'] });
      invalidarListaPrecios(queryClient);
      setModalOpen(false);
      notify(`Multiplicador ${editing ? 'actualizado' : 'creado'} exitosamente.`, 'success');
    },
    onError: (err) => notify(err.response?.data?.nombre?.[0] || err.response?.data?.detail || 'Error al guardar el multiplicador.', 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, destino }) => deleteMultiplicador(id, destino),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['lp-multiplicadores'] });
      invalidarListaPrecios(queryClient);
      setEliminando(null);
      notify(data?.reasignados
        ? `Multiplicador eliminado. ${data.reasignados} producto(s) pasaron a «${data.destino}».`
        : 'Multiplicador eliminado.', 'success');
    },
    onError: (err) => notify(err.response?.data?.error || err.response?.data?.detail || 'No se pudo eliminar el multiplicador.', 'error'),
  });

  const pedirEliminar = async (mult) => {
    try {
      const data = await getImpactoMultiplicador(mult.id);
      setEliminando({ multiplicador: mult, productos: data.productos_asignados ?? 0, destino: '' });
    } catch {
      notify('No se pudo consultar qué productos usan este multiplicador.', 'error');
    }
  };

  const verImpacto = async (mult) => {
    try {
      const data = await getImpactoMultiplicador(mult.id);
      setImpacto({ multiplicador: mult, ...data });
      setNuevoValorSim(mult.valor);
      setSimulacion(null);
    } catch {
      notify('No se pudo calcular el impacto.', 'error');
    }
  };

  const handleSimular = async () => {
    if (!nuevoValorSim || parseFloat(nuevoValorSim) <= 0) {
      notify('Introduce un valor de multiplicador mayor a cero.', 'error');
      return;
    }
    setSimulando(true);
    try {
      const res = await simularMultiplicador(impacto.multiplicador.id, nuevoValorSim);
      setSimulacion(res);
    } catch {
      notify('No se pudo simular el impacto.', 'error');
    } finally {
      setSimulando(false);
    }
  };

  if (isLoading) return <div className="lp-loading">Cargando multiplicadores...</div>;
  if (isError) return <ErrorState message="No se pudieron cargar los multiplicadores." onRetry={refetch} />;

  return (
    <div>
      <div className="lp-tab-toolbar">
        <Button icon={FaPlus} onClick={() => { setEditing(null); setModalOpen(true); }}>Nuevo Multiplicador</Button>
      </div>
      <p className="lp-section-hint">
        El multiplicador <strong>general</strong> es el que usan casi todos los productos por defecto. Puedes crear
        otros con el nombre que quieras y asignarlos por producto, por variante, por categoría o por línea completa.
      </p>
      <div className="ordenes-container ds-card">
        <div className="desktop-view">
          <table className="premium-table">
            <thead>
              <tr>
                <th>Nombre</th><th>Valor</th><th>General</th><th style={{ width: 200 }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {multiplicadores.length === 0 ? (
                <tr><td colSpan="4" className="empty-cell">Sin multiplicadores todavía.</td></tr>
              ) : multiplicadores.map((m) => (
                <tr key={m.id}>
                  <td><span className="product-name">{m.nombre}</span></td>
                  <td>×{fmtMult(m.valor)}</td>
                  <td>{m.es_general ? <Badge tone="success"><FaStar size={11} style={{ marginRight: 4 }} />General</Badge> : <FaRegStar size={14} style={{ opacity: 0.35 }} />}</td>
                  <td>
                    <div className="lp-row-actions">
                      <button className="action-btn" title="Aplicar en lote" onClick={() => setAsignando(m)}><FaLayerGroup size={14} /></button>
                      <button className="action-btn" title="Ver impacto" onClick={() => verImpacto(m)}><FaCalculator size={14} /></button>
                      <button className="action-btn" title="Editar" onClick={() => { setEditing(m); setModalOpen(true); }}><FaEdit size={14} /></button>
                      {!m.es_general && (
                        <button
                          className="action-btn" title="Eliminar"
                          onClick={() => pedirEliminar(m)}
                        >
                          <FaTrash size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <MultiplicadorFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        multiplicador={editing}
        isLoading={saveMutation.isPending}
        onSave={(data) => saveMutation.mutate(data)}
      />

      <AsignarMultiplicadorModal
        isOpen={!!asignando}
        onClose={() => setAsignando(null)}
        multiplicador={asignando}
        notify={notify}
      />

      <Modal open={!!eliminando} onClose={() => setEliminando(null)} title={`Eliminar «${eliminando?.multiplicador.nombre || ''}»`} size="sm"
        footer={<>
          <Button variant="secondary" onClick={() => setEliminando(null)}>Cancelar</Button>
          <Button variant="danger" icon={FaTrash} loading={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate({ id: eliminando.multiplicador.id, destino: eliminando.destino || null })}>Eliminar</Button>
        </>}>
        {eliminando && (
          <div>
            {eliminando.productos > 0 ? (
              <>
                <p><strong>{eliminando.productos}</strong> producto(s) de la lista usan este multiplicador (×{fmtMult(eliminando.multiplicador.valor)}). Pasarán a:</p>
                <select className="ds-input" aria-label="Multiplicador para sus productos" value={eliminando.destino}
                  onChange={(e) => setEliminando({ ...eliminando, destino: e.target.value })}>
                  {multiplicadores.filter(x => x.id !== eliminando.multiplicador.id)
                    .sort((a, b) => Number(b.es_general) - Number(a.es_general))
                    .map(x => <option key={x.id} value={x.es_general ? '' : x.id}>{x.nombre} (×{fmtMult(x.valor)}){x.es_general ? ' · general' : ''}</option>)}
                </select>
                <p className="lp-section-hint">Su precio en la lista de precios cambia con el nuevo multiplicador.</p>
              </>
            ) : <p>Ningún producto de la lista lo usa.</p>}
            <p className="lp-section-hint">Las ventas ya registradas no cambian: cada producto vendido conserva su precio y su multiplicador.</p>
          </div>
        )}
      </Modal>

      <Modal open={!!impacto} onClose={() => { setImpacto(null); setSimulacion(null); }} title="Impacto y Simulación de Multiplicador" size="md">
        {impacto && (
          <div>
            <p>
              <strong>{impacto.multiplicador.nombre}</strong> (×{fmtMult(impacto.multiplicador.valor)}) afecta actualmente a{' '}
              <strong>{impacto.variantes_afectadas}</strong> variante(s)
              {impacto.multiplicador.es_general ? ' (incluye las que no tienen un multiplicador propio asignado).' : '.'}
            </p>

            <div style={{ marginTop: '1rem', padding: '0.85rem', background: 'var(--surface, var(--surface-muted))', borderRadius: '6px', border: '1px solid var(--border, var(--border))' }}>
              <h5 style={{ margin: '0 0 0.5rem 0', fontSize: '0.9rem', color: 'var(--text, var(--text))' }}>Simular nuevo valor</h5>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  className="ds-input"
                  type="number"
                  step="0.01"
                  min="0.1"
                  style={{ width: '120px' }}
                  value={nuevoValorSim}
                  onChange={(e) => setNuevoValorSim(e.target.value)}
                  placeholder="Ej: 2.20"
                />
                <Button size="sm" variant="primary" loading={simulando} onClick={handleSimular}>
                  Simular impacto
                </Button>
              </div>

              {simulacion && (
                <div style={{ marginTop: '1rem' }}>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary, var(--text-secondary))', marginBottom: '0.5rem' }}>
                    Variantes afectadas: <strong>{simulacion.variantes_afectadas}</strong>. Mostrando {simulacion.ejemplos.length} ejemplos:
                  </div>
                  <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
                    <table className="premium-table" style={{ fontSize: '0.8rem' }}>
                      <thead>
                        <tr>
                          <th>Producto</th>
                          <th>Precio Actual</th>
                          <th>Precio Simulado</th>
                          <th>Diferencia</th>
                        </tr>
                      </thead>
                      <tbody>
                        {simulacion.ejemplos.map((ej, idx) => (
                          <tr key={idx}>
                            <td>{ej.linea_nombre} — {ej.variante_nombre}</td>
                            <td>{formatCOP(parseFloat(ej.precio_actual))}</td>
                            <td style={{ fontWeight: 600 }}>{formatCOP(parseFloat(ej.precio_nuevo))}</td>
                            <td style={{ color: parseFloat(ej.diferencia) >= 0 ? '#4c7a4f' : '#a8432f', fontWeight: 600 }}>
                              {parseFloat(ej.diferencia) >= 0 ? `+${formatCOP(parseFloat(ej.diferencia))}` : formatCOP(parseFloat(ej.diferencia))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ─── Matriz de Grupos ───────────────────────────────────────────────────────

function GrupoFormModal({ isOpen, onClose, grupo, onSave, isLoading }) {
  const [form, setForm] = useState({ nombre: '', tipo: 'tela', orden: 0 });

  useEffect(() => {
    if (grupo) {
      setForm({ nombre: grupo.nombre, tipo: grupo.tipo, orden: grupo.orden });
    } else {
      setForm({ nombre: '', tipo: 'tela', orden: 0 });
    }
  }, [grupo, isOpen]);

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={grupo ? 'Editar Grupo' : 'Nuevo Grupo'}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="lp-grupo-form" loading={isLoading}>
            {grupo ? 'Guardar Cambios' : 'Crear Grupo'}
          </Button>
        </>
      }
    >
      <form
        id="lp-grupo-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ id: grupo?.id, nombre: form.nombre, tipo: form.tipo, orden: parseInt(form.orden, 10) || 0 });
        }}
      >
        <div className="ds-field">
          <label className="ds-label">Nombre</label>
          <input
            className="ds-input" value={form.nombre}
            onChange={(e) => setForm({ ...form, nombre: e.target.value })}
            placeholder="Ej. Cuero Nacional, Grupo 6..."
            required
          />
        </div>
        <div className="ds-field">
          <label className="ds-label">Material</label>
          <select className="ds-input" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
            <option value="tela">Tela (se cotiza por metro)</option>
            <option value="cuero">Cuero (se cotiza por decímetro)</option>
          </select>
        </div>
        <div className="ds-field">
          <label className="ds-label">Orden</label>
          <input className="ds-input" type="number" value={form.orden} onChange={(e) => setForm({ ...form, orden: e.target.value })} />
        </div>
      </form>
    </Modal>
  );
}

function MatrizTab({ notify }) {
  const queryClient = useQueryClient();
  const [grupoModalOpen, setGrupoModalOpen] = useState(false);
  const [editingGrupo, setEditingGrupo] = useState(null);
  const [impacto, setImpacto] = useState(null);

  const { data: grupos = [], isLoading } = useQuery({ queryKey: ['lp-grupos'], queryFn: getGruposTela });

  const updatePrecioMutation = useMutation({
    mutationFn: ({ id, precio_por_metro }) => updateGrupoTela(id, { precio_por_metro }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lp-grupos'] });
      invalidarListaPrecios(queryClient);
      notify('Precio actualizado.', 'success');
    },
    onError: () => notify('Error al actualizar el precio.', 'error'),
  });

  const saveGrupoMutation = useMutation({
    mutationFn: ({ id, ...data }) => (id ? updateGrupoTela(id, data) : createGrupoTela(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lp-grupos'] });
      invalidarListaPrecios(queryClient);
      setGrupoModalOpen(false);
      notify(`Grupo ${editingGrupo ? 'actualizado' : 'creado'} exitosamente.`, 'success');
    },
    onError: (err) => notify(err.response?.data?.nombre?.[0] || err.response?.data?.detail || 'Error al guardar el grupo.', 'error'),
  });

  const deleteGrupoMutation = useMutation({
    mutationFn: (id) => deleteGrupoTela(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['lp-grupos'] });
      invalidarListaPrecios(queryClient);
      setImpacto(null);
      notify('Grupo eliminado.', 'success');
    },
    onError: (err) => notify(err.response?.data?.detail || 'No se pudo eliminar el grupo.', 'error'),
  });

  const verImpactoGrupo = async (grupo) => {
    try {
      const data = await getImpactoGrupoTela(grupo.id);
      setImpacto({ grupo, ...data });
    } catch {
      notify('No se pudo calcular el impacto.', 'error');
    }
  };

  return (
    <div>
      <div className="lp-tab-toolbar">
        <Button icon={FaPlus} onClick={() => { setEditingGrupo(null); setGrupoModalOpen(true); }}>Nuevo Grupo</Button>
      </div>
      <p className="lp-section-hint">
        El precio por metro/decímetro de cada grupo es el mismo para cualquier tipo de producto — no depende de la
        categoría. Arrastra los grupos para cambiar el orden en que se muestran; los dos primeros de tela son los que
        cubren «Cojines incluidos».
      </p>

      {isLoading ? (
        <div className="lp-loading">Cargando grupos...</div>
      ) : grupos.length === 0 ? (
        <EmptyState title="Sin grupos todavía" message='Crea el primero con "Nuevo Grupo" — ej. Grupo 1, Cuero Nacional...' />
      ) : (
        <div className="ds-card lp-grupos-lista">
          <div className="lp-grupo-fila lp-grupo-fila--cabeza" aria-hidden="true"><span>Grupo</span><span>Material</span><span>Precio</span><span>Acciones</span></div>
          {/* Se ordenan arrastrando el asa (2026-10-21): es el orden de la consulta. */}
          <VariantesOrdenables linea={{ nombre: 'Grupos', variantes: grupos }} notify={notify} etiquetaLista="Grupos de tela y cuero"
            onGuardar={async (ids) => { await ordenarGruposTela(ids); await queryClient.invalidateQueries({ queryKey: ['lp-grupos'] }); invalidarListaPrecios(queryClient); }}>
            {(grupo) => {
              const esCuero = grupo.tipo === 'cuero';
              return (
                <div className="lp-grupo-fila">
                  <span className="product-name">{grupo.nombre}</span>
                  <span><Badge tone={esCuero ? 'accent' : 'neutral'}>{esCuero ? 'Cuero' : 'Tela'}</Badge></span>
                  <CampoPrecio label={`Precio de ${grupo.nombre}`} valor={grupo.precio_por_metro}
                    sufijo={`/ ${grupo.unidad_medida || (esCuero ? 'decímetro' : 'metro')}`}
                    onCommit={(valor) => updatePrecioMutation.mutateAsync({ id: grupo.id, precio_por_metro: valor })} />
                  <div className="lp-row-actions">
                    <button className="action-btn" title="Ver impacto" onClick={() => verImpactoGrupo(grupo)}><FaCalculator size={14} /></button>
                    <button className="action-btn" title="Editar" onClick={() => { setEditingGrupo(grupo); setGrupoModalOpen(true); }}><FaEdit size={14} /></button>
                    <button className="action-btn" title="Eliminar"
                      onClick={() => { if (window.confirm(`¿Eliminar el grupo "${grupo.nombre}"? Se borrarán también los precios propios de detalles que lo usen.`)) deleteGrupoMutation.mutate(grupo.id); }}>
                      <FaTrash size={14} />
                    </button>
                  </div>
                </div>
              );
            }}
          </VariantesOrdenables>
        </div>
      )}

      <GrupoFormModal
        isOpen={grupoModalOpen}
        onClose={() => setGrupoModalOpen(false)}
        grupo={editingGrupo}
        isLoading={saveGrupoMutation.isPending}
        onSave={(data) => saveGrupoMutation.mutate(data)}
      />

      <Modal open={!!impacto} onClose={() => setImpacto(null)} title="Impacto de este grupo" size="sm">
        {impacto && (
          <div>
            <p>
              <strong>{impacto.grupo.nombre}</strong> tiene{' '}
              <strong>{impacto.precios_variante_afectados}</strong> variante(s) con un precio propio fijado para
              este grupo (se pierde si lo eliminas). Además, cualquier otro producto con tela que no tenga un
              precio propio deja de poder cotizarse en este grupo.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ─── Líneas y Variantes ─────────────────────────────────────────────────────

function FotosEditor({ fotos, onChange, notify }) {
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    try {
      const formData = new FormData();
      files.forEach((f) => formData.append('images', f));
      const res = await uploadListaPreciosFoto(formData);
      onChange([...(fotos || []), ...(res.urls || [])]);
    } catch {
      notify('No se pudo subir la imagen.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const mover = (idx, dir) => {
    const nuevas = [...fotos];
    const j = idx + dir;
    if (j < 0 || j >= nuevas.length) return;
    [nuevas[idx], nuevas[j]] = [nuevas[j], nuevas[idx]];
    onChange(nuevas);
  };

  const quitar = (idx) => onChange(fotos.filter((_, i) => i !== idx));

  return (
    <div className="lp-fotos-editor">
      <div className="lp-fotos-grid">
        {(fotos || []).map((url, idx) => (
          <div key={url + idx} className="lp-foto-item">
            <img src={url} alt="" />
            {idx === 0 && <span className="lp-foto-portada">Portada</span>}
            <div className="lp-foto-actions">
              <button type="button" onClick={() => mover(idx, -1)} disabled={idx === 0}>◀</button>
              <button type="button" onClick={() => quitar(idx)}>✕</button>
              <button type="button" onClick={() => mover(idx, 1)} disabled={idx === fotos.length - 1}>▶</button>
            </div>
          </div>
        ))}
        <label className="lp-foto-upload">
          <FaUpload />
          <span>{uploading ? 'Subiendo...' : 'Agregar'}</span>
          <input type="file" accept="image/*" multiple hidden onChange={handleUpload} disabled={uploading} />
        </label>
      </div>
    </div>
  );
}

function NotasEditor({ notas, onChange }) {
  // Estado local controlado (no `defaultValue` por-item): las notas viven
  // en un único campo JSON en el servidor, así que cada guardado manda el
  // arreglo completo. Si "agregar"/"quitar" leyeran directo del prop
  // `notas`, dos acciones seguidas (ej. agregar dos notas rápido) podrían
  // dispararse antes de que el refetch de la primera vuelva, y la segunda
  // pisaría el arreglo con una versión desactualizada. Construir siempre
  // sobre el estado local evita esa pérdida de datos.
  const [lista, setLista] = useState(() => (Array.isArray(notas) ? notas : (notas ? [notas] : [])));
  useEffect(() => {
    setLista(Array.isArray(notas) ? notas : (notas ? [notas] : []));
  }, [notas]);

  const [nueva, setNueva] = useState('');
  const commit = (nuevas) => {
    const limpias = nuevas.map((n) => n.trim()).filter(Boolean);
    setLista(limpias);
    const guardadas = Array.isArray(notas) ? notas : (notas ? [notas] : []);
    if (JSON.stringify(limpias) !== JSON.stringify(guardadas)) onChange(limpias);
  };
  const agregar = () => {
    if (!nueva.trim()) return;
    commit([...lista, nueva]);
    setNueva('');
  };
  // El texto de cada nota crece con su contenido (sin barra de desplazamiento).
  const ajustar = (el) => { if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; } };

  return (
    <div className="lp-notas">
      {lista.length > 0 && (
        <ul className="lp-notas__lista">
          {lista.map((nota, idx) => (
            <li key={idx} className="lp-nota">
              <textarea className="lp-nota__texto" rows={1} value={nota} aria-label={`Nota ${idx + 1}`} ref={ajustar}
                onChange={(e) => { const nuevas = [...lista]; nuevas[idx] = e.target.value; setLista(nuevas); ajustar(e.target); }}
                onBlur={() => commit(lista)} />
              <button type="button" className="lp-nota__quitar" aria-label={`Quitar nota ${idx + 1}`} title="Quitar nota"
                onClick={() => commit(lista.filter((_, i) => i !== idx))}>
                <FaTimes size={10} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="lp-notas__nueva">
        <input className="lp-nota__input" value={nueva} aria-label="Nueva nota" placeholder="Nueva nota… (Enter para guardar)"
          onChange={(e) => setNueva(e.target.value)} onBlur={agregar}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } if (e.key === 'Escape') setNueva(''); }} />
        <button type="button" className="lp-nota__agregar" aria-label="Agregar nota" disabled={!nueva.trim()} onMouseDown={(e) => e.preventDefault()} onClick={agregar}>
          <FaPlus size={10} />
        </button>
      </div>
    </div>
  );
}

function VarianteEditor({ variante, linea, lineasGrupo, grupos, multiplicadores, notify, proveedorControl }) {
  const queryClient = useQueryClient();
  const [expandido, setExpandido] = useState(false);

  const invalidar = () => invalidarListaPrecios(queryClient, linea.id);

  const updateVarianteMut = useMutation({
    scope: { id: `lp-variante-${variante.id}` },
    mutationFn: (data) => updateVariante(variante.id, data),
    // El PATCH ya confirma y devuelve los precios de esta variante. Mostrar
    // Guardado sin esperar el refresco de los conjuntos que la utilizan.
    onSuccess: data => { invalidarListaPrecios(queryClient, linea.id, data); },
    onError: () => notify('Error al actualizar el detalle.', 'error'),
  });
  const deleteVarianteMut = useMutation({
    mutationFn: () => deleteVariante(variante.id),
    onSuccess: invalidar,
    onError: () => notify('Error al eliminar el detalle.', 'error'),
  });
  const updatePrecioMut = useMutation({
    mutationFn: ({ id, ...data }) => (id ? updatePrecioVariante(id, data) : createPrecioVariante(data)),
    onSuccess: invalidar,
    onError: () => notify('Error al fijar el precio manual.', 'error'),
  });
  const clearPrecioMut = useMutation({
    mutationFn: ({ id, ...data }) => updatePrecioVariante(id, { ...data, precio_manual: null }),
    onSuccess: invalidar,
    onError: () => notify('Error al quitar el override.', 'error'),
  });
  const deletePrecioMut = useMutation({
    mutationFn: (id) => deletePrecioVariante(id),
    onSuccess: invalidar,
    onError: () => notify('Error al eliminar el precio.', 'error'),
  });

  const gruposFaltantes = grupos.filter((g) => (variante.componentes?.length || (g.tipo === 'cuero' ? variante.decimetraje_cuero : variante.metraje_tela)) && !variante.precios.some((p) => p.grupo === g.id));

  return (
    <div className={`lp-variante-card${proveedorControl || variante.componentes?.length ? ' lp-variante-card--proveedor' : ''}${expandido ? ' lp-variante-card--open' : ''}`} data-estado={updateVarianteMut.isPending || updatePrecioMut.isPending || clearPrecioMut.isPending || deletePrecioMut.isPending ? 'guardando' : undefined}>
      <div className="lp-variante-header lp-variante-captura">
        <div className="lp-captura-identidad">
          {linea.referencia ? <div className="lp-subcategoria-identidad"><NombreSubcategoria subcategoria={variante.subcategoria} nombre={variante.nombre} referencia={linea.referencia} /><CategoriaSubcategoria subcategoria={variante.subcategoria} nombre={variante.nombre} categoria={variante.categoria} categoriaNombre={variante.categoria_nombre} referencia={linea.referencia} />{variante.costo_confirmado === false && <em>Pendiente de costo</em>}</div>
            : <CampoPrecio tipo="texto" label="Producto / medida" valor={variante.nombre} onCommit={(nombre) => updateVarianteMut.mutateAsync({ nombre })} />}
          <div className="lp-captura-insignias">{variante.cargos.some((c) => c.tipo === 'decorativos') && <span className="lp-decorativos-badge" title="Cojines incluidos: 2 decorativos por unidad"><FaCouch size={9} /> Decorativos x2</span>}
            {!!variante.componentes?.length && <span className="lp-juego-badge" title={variante.componentes.map(c => `${c.cantidad} ${c.variante_nombre}`).join(' + ')}><FaLayerGroup size={10} /> Conjunto</span>}
          </div>
        </div>
        {variante.componentes?.length ? <ProveedoresAgrupacion componentes={variante.componentes} /> : proveedorControl}
        {variante.componentes?.length ? <div className="lp-captura lp-captura-costo lp-costo-total-producto"><label htmlFor={`costo-total-${variante.id}`}>Costo total del producto</label><div className="lp-captura-control"><input id={`costo-total-${variante.id}`} className="lp-inline-input" value={formatCOP(variante.costo_total_producto)} readOnly /></div><small>Base sin tela/cuero</small></div>
          : <CampoPrecio label="Costo base" valor={variante.costo_confirmado === false ? null : variante.costo_base} placeholder="Indica el costo" className="lp-captura-costo" onCommit={(costo_base) => updateVarianteMut.mutateAsync({ costo_base })} />}
        {variante.componentes?.length ? <p className="lp-consumo-heredado">Consumos según las piezas del conjunto</p> : <div className="lp-consumos" role="group" aria-label={`Materiales de ${variante.nombre}`}>
          <ConsumoMaterial material="tela" valor={variante.metraje_tela} onCommit={(metraje_tela) => updateVarianteMut.mutateAsync({ metraje_tela })} />
          <ConsumoMaterial material="cuero" valor={variante.decimetraje_cuero} onCommit={(decimetraje_cuero) => updateVarianteMut.mutateAsync({ decimetraje_cuero })} />
        </div>}
        <CampoPrecio label="Tope Dcto" tipo="decimal" valor={variante.descuento_maximo} nullable min={0} max={100} sufijo="%" placeholder="25"
          className="lp-captura-descuento" onCommit={(descuento_maximo) => updateVarianteMut.mutateAsync({ descuento_maximo })} />
        <span
          className={`lp-multiplicador-badge ${variante.multiplicador ? 'lp-multiplicador-badge--custom' : ''}`}
          title={variante.multiplicador ? `Multiplicador propio: ${variante.multiplicador_nombre}` : 'Usa el multiplicador general'}
        >
          ×{Number(variante.multiplicador_efectivo).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}
        </span>
        {/* Publicar va a la derecha, antes de expandir (2026-10-22): no desalinea los campos. */}
        {linea.referencia && <div className="lp-captura-publicar"><PublicacionSubcategoria variante={variante} lineaId={linea.id} notify={notify} /></div>}
        {!linea.referencia && <button className="action-btn" title="Eliminar detalle" onClick={(e) => { e.stopPropagation(); if (window.confirm(`¿Eliminar "${variante.nombre}"?`)) deleteVarianteMut.mutate(); }}>
          <FaTrash size={13} />
        </button>}
        <button type="button" className="lp-variante-expand" aria-expanded={expandido}
          aria-controls={`variante-detalle-${variante.id}`} aria-label={`${expandido ? 'Contraer' : 'Expandir'} ${variante.nombre}`}
          onClick={(e) => { e.stopPropagation();
            if (expandido && e.currentTarget.closest('.lp-variante-card').querySelector('[data-estado="error"], [data-estado="pendiente"], [data-estado="guardando"]')) {
              notify('Confirma o corrige los campos pendientes antes de cerrar el detalle.', 'warning'); return;
            }
            setExpandido(!expandido); }}>
          {expandido ? <FaChevronUp /> : <FaChevronDown />}
        </button>
      </div>

      {expandido && (() => {
        // Un grupo «no aplica» si su material (tela o cuero) no está configurado y no tiene precio manual.
        const ventaDe = (grupo) => (variante.precios_venta || []).find((f) => (f.grupo ?? null) === (grupo ?? null));
        const aplica = (p) => p.precio_manual != null || p.grupo == null || !variante.precios_venta || !!ventaDe(p.grupo);
        const visibles = variante.precios.filter(aplica);
        const ocultos = variante.precios.filter((p) => !aplica(p));
        const sueltos = (variante.precios_venta || []).filter((f) => !variante.precios.some((p) => (p.grupo ?? null) === (f.grupo ?? null)));
        const fila = (p) => {
          const nombre = p.grupo_nombre || 'Único';
          const venta = ventaDe(p.grupo);
          return (
            <tr key={p.id} className={p.precio_manual != null ? 'is-manual' : ''}>
              <th scope="row">{nombre}{p.precio_manual != null && <span className="lp-override-badge" title="Precio manual: no usa el cálculo"><FaLock size={9} /> Manual</span>}</th>
              <td className="lp-pt-num lp-pt-calc" data-titulo="Calculado">{aplica(p) ? formatCOP(p.precio_calculado) : '—'}</td>
              <td className="lp-pt-manual"><CampoPrecio label={`Precio manual de ${nombre}`} valor={p.precio_manual} placeholder="Automático"
                onCommit={(precio_manual) => updatePrecioMut.mutateAsync({ id: p.id, variante: variante.id, grupo: p.grupo, precio_manual })} /></td>
              <td className="lp-pt-num lp-pt-venta" data-titulo="Venta">{venta ? formatCOP(venta.precio) : '—'}</td>
              <td className="lp-pt-acciones">
                {p.precio_manual != null && (
                  <button type="button" className="action-btn" title="Volver al precio calculado" aria-label={`Volver al calculado en ${nombre}`} onClick={() => clearPrecioMut.mutate({ id: p.id, variante: variante.id, grupo: p.grupo })}>
                    <FaCalculator size={11} />
                  </button>
                )}
                <button type="button" className="action-btn" title="Quitar este grupo" aria-label={`Quitar ${nombre}`} onClick={() => deletePrecioMut.mutate(p.id)}><FaTrash size={11} /></button>
              </td>
            </tr>
          );
        };
        const cabeza = <thead><tr><th scope="col">Grupo</th><th scope="col" className="lp-pt-num">Calculado</th><th scope="col">Precio manual</th><th scope="col" className="lp-pt-num">Venta</th><th scope="col"><span className="sr-only">Acciones</span></th></tr></thead>;
        return (
          <div className="lp-variante-body" id={`variante-detalle-${variante.id}`}>
            {(!linea.referencia || !!variante.componentes?.length) && <AgrupacionVariante variante={variante} linea={linea} lineasGrupo={lineasGrupo} general={multiplicadores.find(m => m.es_general)?.valor} notify={notify} />}
            <section className="lp-detalle-precios" aria-label={`Precios por grupo de ${variante.nombre}`}>
              <p className="lp-section-label">Precios por grupo <small>Manual vacío = usa el calculado</small></p>
              {visibles.length > 0 && <table className="lp-precios-tabla">{cabeza}<tbody>{visibles.map(fila)}</tbody></table>}
              {!visibles.length && !ocultos.length && <p className="lp-section-hint">Sin grupos todavía.</p>}
              {ocultos.length > 0 && (
                <details className="lp-precios-ocultos">
                  <summary>{ocultos.length} grupo{ocultos.length === 1 ? '' : 's'} sin material configurado <span>({ocultos.map((p) => p.grupo_nombre).join(', ')})</span></summary>
                  <table className="lp-precios-tabla">{cabeza}<tbody>{ocultos.map(fila)}</tbody></table>
                </details>
              )}
              {sueltos.length > 0 && <p className="lp-section-hint">Venta: {sueltos.map((f) => `${f.grupo_nombre || 'Precio único'} ${formatCOP(f.precio)}`).join(' · ')}</p>}
              {gruposFaltantes.length > 0 && (
                <div className="lp-precio-add">
                  {gruposFaltantes.map((g) => (
                    <Button key={g.id} size="sm" variant="ghost" icon={FaPlus} onClick={() => updatePrecioMut.mutate({ variante: variante.id, grupo: g.id })}>
                      {g.nombre}
                    </Button>
                  ))}
                </div>
              )}
            </section>

            <div className="lp-detalle-lateral">
              <div className="lp-variante-section lp-margen">
                <label className="lp-section-label" htmlFor={`margen-${variante.id}`}><FaPercent size={10} /> Margen</label>
                <select id={`margen-${variante.id}`} className="lp-inline-input lp-inline-select" value={variante.multiplicador ?? ''}
                  onChange={(e) => updateVarianteMut.mutate({ multiplicador: e.target.value || null })}>
                  <option value="">General</option>
                  {multiplicadores.map((m) => (
                    <option key={m.id} value={m.id}>{m.nombre} (×{fmtMult(m.valor)})</option>
                  ))}
                </select>
                <span className="lp-multiplicador-resultado">×{Number(variante.multiplicador_efectivo).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}</span>
              </div>

              {!variante.componentes?.length && <div className="lp-variante-section lp-variacion-cuero">
                <label className="lp-section-label" htmlFor={`variacion-cuero-${variante.id}`}>Variación en cuero <small>Cambia el costo al tapizar en cuero, antes del multiplicador{variante.variacion_cuero_tipo === 'porcentaje' ? ' · % solo sobre el costo base del mueble, no sobre el cuero' : ''}</small></label>
                <div className="lp-variacion-cuero-campos">
                  <select id={`variacion-cuero-${variante.id}`} className="lp-inline-input lp-inline-select" value={variante.variacion_cuero_tipo || ''}
                    disabled={updateVarianteMut.isPending} onChange={(e) => updateVarianteMut.mutate({ variacion_cuero_tipo: e.target.value })}>
                    <option value="">Sin variación</option><option value="pesos">En pesos ($)</option><option value="porcentaje">En porcentaje (%)</option>
                  </select>
                  {variante.variacion_cuero_tipo === 'pesos' && <CampoPrecio key="pesos" label="Variación en pesos" valor={variante.variacion_cuero_valor} nullable permiteNegativo placeholder="$0"
                    onCommit={(variacion_cuero_valor) => updateVarianteMut.mutateAsync({ variacion_cuero_valor })} />}
                  {variante.variacion_cuero_tipo === 'porcentaje' && <CampoPrecio key="pct" tipo="decimal" label="Variación en porcentaje" valor={variante.variacion_cuero_valor} nullable permiteNegativo
                    min={-99.99} max={1000} sufijo="%" placeholder="0" onCommit={(variacion_cuero_valor) => updateVarianteMut.mutateAsync({ variacion_cuero_valor })} />}
                </div>
              </div>}

              <div className="lp-variante-section">
                <p className="lp-section-label"><FaStickyNote size={10} /> Notas</p>
                <NotasEditor notas={variante.notas} onChange={(nuevas) => updateVarianteMut.mutate({ notas: nuevas })} />
              </div>

            </div>

            {/* Cargos a todo el ancho del detalle (2026-10-27): en computador cada cargo en una línea. */}
            <div className="lp-variante-section lp-detalle-cargos">
              <p className="lp-section-label">Cargos <small>Obligatorio va en el precio · opcional habilitado aparece ya seleccionado al cotizar</small></p>
              <CargosVariante variante={variante} lineaId={linea.id} notify={notify} />
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function LineaFormModal({ isOpen, onClose, linea, onSave, isLoading, notify, error }) {
  const [form, setForm] = useState({ notas: '', fotos: [], es_decorativo: false });

  useEffect(() => {
    if (linea) {
      setForm({ notas: linea.notas || '', fotos: linea.fotos || [], es_decorativo: !!linea.es_decorativo });
    } else {
      setForm({ notas: '', fotos: [], es_decorativo: false });
    }
  }, [linea, isOpen]);

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title={`Precios de ${linea?.nombre || 'la referencia'}`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="lp-linea-form" loading={isLoading}>Guardar cambios</Button>
        </>
      }
    >
      <form id="lp-linea-form" onSubmit={(e) => { e.preventDefault(); onSave({ id: linea?.id, ...form }); }}>
        {error && <div className="ds-error-box" role="alert">{error}</div>}
        <p className="lp-ref-identidad"><strong>{linea?.nombre}</strong><span>{linea?.proveedor_nombre}</span><small>Nombre, proveedor y clasificación se toman de Referencias.</small></p>
        <div className="ds-field">
          <label className="ds-label">Notas</label>
          <textarea className="ds-input" rows={2} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} placeholder='Ej: "modificaciones mínimas aumentan 7%"' />
        </div>
        <div className="ds-field lp-checkbox-field"><label><input type="checkbox" checked={form.es_decorativo} onChange={e => setForm({ ...form, es_decorativo: e.target.checked })} /> Sus productos son decorativos para «Cojines incluidos»</label></div>
        <div className="ds-field">
          <label className="ds-label">Fotos</label>
          <FotosEditor fotos={form.fotos} onChange={(fotos) => setForm({ ...form, fotos })} notify={notify} />
        </div>
      </form>
    </Modal>
  );
}

const LineaRow = memo(function LineaRow({ linea: resumen, grupos, categorias, multiplicadores, onEdit, notify, abrirInicial = false }) {
  const [expandido, setExpandido] = useState(abrirInicial);
  const contenedor = useRef(null);
  const queryClient = useQueryClient();
  const detalle = useQuery({
    queryKey: ['lp-linea', resumen.id], queryFn: ({ signal }) => getLinea(resumen.id, { signal }),
    enabled: expandido, staleTime: 60_000,
  });
  const datosLinea = detalle.data || resumen;
  const linea = { ...datosLinea, variantes: ordenarSubcategorias(datosLinea.variantes, datosLinea.disposicion) };
  useEffect(() => {
    if (!detalle.data) return;
    actualizarLineaEnCache(queryClient, detalle.data.id, () => detalle.data);
  }, [detalle.data, queryClient]);

  const sincronizar = useMutation({
    mutationFn: () => sincronizarSubcategorias(linea.id),
    onSuccess: data => { actualizarLineaEnCache(queryClient, linea.id, () => data); invalidarListaPrecios(queryClient, linea.id); },
    onError: error => notify(mensajeDeError(error, 'No se pudieron actualizar las subcategorías.'), 'error'),
  });
  const deleteLineaMut = useMutation({
    mutationFn: () => deleteLinea(linea.id),
    onSuccess: () => {
      invalidarListaPrecios(queryClient);
      notify('Línea eliminada.', 'success');
    },
    onError: () => notify('Error al eliminar la línea.', 'error'),
  });

  const categoriasDeLinea = [...new Set(linea.variantes.map((v) => v.categoria_nombre))];
  const puedeRevisar = () => {
    if (contenedor.current?.querySelector('[data-estado="error"], [data-estado="pendiente"], [data-estado="guardando"]')) {
      notify('Confirma o corrige los campos pendientes antes de configurar los precios.', 'warning'); return false;
    }
    return true;
  };
  const configurarPrecios = e => {
    e.stopPropagation();
    if (puedeRevisar()) onEdit(linea);
  };

  return (
    <div className="ds-card lp-linea-card" ref={contenedor}>
      <div className="lp-linea-header" onClick={(e) => {
        if (expandido && e.currentTarget.closest('.lp-linea-card').querySelector('[data-estado="error"], [data-estado="pendiente"], [data-estado="guardando"]')) {
          notify('Confirma o corrige los campos pendientes antes de cerrar la línea.', 'warning'); return;
        }
        setExpandido(!expandido);
      }}>
        <div className="lp-linea-foto">
          {linea.fotos?.[0] ? <img src={linea.fotos[0]} alt="" /> : <FaImage />}
        </div>
        <div className="lp-linea-info">
          <span className="lp-linea-nombre">{linea.nombre}</span>
          <span className="lp-linea-proveedor">{linea.proveedor_nombre}{linea.referencia && ` · Ref. #${linea.referencia}`}</span>
          <span className="lp-linea-sub">{categoriasDeLinea.join(' · ') || 'Sin productos todavía'} · {linea.variantes.length} subcategoría(s)</span>
        </div>
        {linea.variantes.some(v => v.publicado) ? <Badge tone="success">Con subcategorías publicadas</Badge> : <Badge tone="neutral">Borrador</Badge>}
        <button className="action-btn" title="Configurar precios" aria-label={`Configurar precios de ${linea.nombre}`} onClick={configurarPrecios}><FaEdit size={14} /></button>
        <button
          className="action-btn"
          title="Quitar configuración de precios"
          onClick={(e) => { e.stopPropagation(); if (window.confirm(`¿Quitar los precios de "${linea.nombre}"? La referencia se conserva.`)) deleteLineaMut.mutate(); }}
        >
          <FaTrash size={14} />
        </button>
        {expandido ? <FaChevronUp /> : <FaChevronDown />}
      </div>
      {expandido && !detalle.data && <div className="lp-linea-variantes" role="status">{detalle.isError
        ? <ErrorState message="No se pudieron cargar los precios de esta referencia." onRetry={detalle.refetch} /> : 'Cargando precios…'}</div>}
      {expandido && detalle.data && (
        <div className="lp-linea-variantes" aria-busy={detalle.isFetching}>
          {detalle.isFetching && <p className="lp-section-hint" role="status">Actualizando precios…</p>}
          {detalle.isError && <ErrorState message="No se pudieron actualizar los precios. Reintenta para confirmar los cálculos." onRetry={detalle.refetch} />}
          <VariantesOrdenables linea={linea} notify={notify}>{v => (
            <VarianteEditor variante={v} linea={linea} grupos={grupos} categorias={categorias} multiplicadores={multiplicadores} notify={notify} />
          )}</VariantesOrdenables>
          <div className="lp-agregar-variante-row">
            <span className="lp-section-hint">Categorías y subcategorías del catálogo de Referencias.</span>
            {linea.subcategorias?.filter(s => !linea.disposicion?.retiradas?.includes(s.id)).some(s => !linea.variantes.some(v => v.subcategoria === s.id)) && <Button size="sm" variant="secondary" loading={sincronizar.isPending} onClick={() => sincronizar.mutate()}>Actualizar subcategorías</Button>}
            {!linea.subcategorias?.length && <p className="lp-section-hint">Asigna subcategorías en Referencias para agregar sus costos.</p>}
          </div>
          <EspecialesLinea linea={linea} grupos={grupos} multiplicadores={multiplicadores} notify={notify} />
        </div>
      )}
    </div>
  );
});

function ReferenciaPreciosRow({ referencia, onConfigurar, ...props }) {
  const client = useQueryClient();
  const [abrir, setAbrir] = useState(false);
  const configurar = useMutation({
    mutationFn: () => createLinea({ referencia: referencia.id, activo: false }),
    onSuccess: data => {
      onConfigurar(referencia.id);
      setAbrir(true);
      client.setQueryData(['lp-linea', data.id], data);
      client.setQueriesData({ queryKey: ['lp-referencias'] }, prev => prev?.map(r => r.id === referencia.id ? { ...r, linea: data } : r));
    },
  });
  if (referencia.linea) return <LineaRow linea={referencia.linea} {...props} abrirInicial={abrir} />;
  return <div className="ds-card lp-ref-sin-precios">
    <div className="lp-ref-identidad"><strong>{referencia.nombre}</strong><span>{referencia.proveedor_nombre}</span>
      <small>Ref. #{referencia.id} · {referencia.categorias?.map(c => c.nombre).join(' · ') || 'Sin clasificación'} · Sin precios</small></div>
    {!!referencia.subcategorias?.length && <div className="lp-ref-tipos">{referencia.subcategorias.map(s => <span key={s.id}><small>{s.categoria_nombre}</small>{s.nombre}</span>)}</div>}
    <Button size="sm" variant="secondary" loading={configurar.isPending} onClick={() => configurar.mutate()} aria-label={`Configurar ${referencia.nombre} de ${referencia.proveedor_nombre}`}>Configurar precios</Button>
    {configurar.isError && <div role="alert" className="ds-error-box">{mensajeDeError(configurar.error, 'No se pudo abrir la configuración. Intenta de nuevo.')}</div>}
  </div>;
}

function GrupoReferencias({ grupo, modo, busqueda, notify, onDuplicada, children }) {
  const [abierto, setAbierto] = useState(!!busqueda);
  const [montado, setMontado] = useState(abierto);
  const contenedor = useRef(null);
  useEffect(() => { if (busqueda) { setAbierto(true); setMontado(true); } }, [busqueda]);
  const cambiar = () => {
    if (abierto && contenedor.current?.querySelector('[data-estado="error"], [data-estado="pendiente"], [data-estado="guardando"]')) {
      notify('Confirma o corrige los campos pendientes antes de cerrar el grupo.', 'warning'); return;
    }
    setAbierto(!abierto); setMontado(true);
  };
  // (2026-12-03) Los nombres, no solo cuántos: así se ve que la referencia ya está con el nuevo proveedor.
  const nombresProveedores = [...new Map(grupo.referencias.map(r => [r.proveedor ?? r.proveedor_nombre, r.proveedor_nombre || 'Sin proveedor'])).values()];
  const proveedores = nombresProveedores.length;
  const filasSub = subcategoriasReferencia(grupo.referencias);
  const subcategorias = filasSub.length;
  const hasPermission = usePermissions();
  const [agregando, setAgregando] = useState(false);
  const [duplicando, setDuplicando] = useState(false);
  const puedeAgregar = modo === 'referencia' && (hasPermission('EDITAR_LISTA_PRECIOS') || hasPermission('ADMINISTRAR_REFERENCIAS'));
  const puedeDuplicar = modo === 'referencia' && hasPermission('ADMINISTRAR_REFERENCIAS');
  return <section className={`lp-grupo-referencias${puedeAgregar || puedeDuplicar ? ' lp-grupo-referencias--con-accion' : ''}`} ref={contenedor}>
    {/* (2026-10-28) Nueva subcategoría para esta referencia, a la vista sin tener que abrirla.
        (2026-12-03) Duplicar: la misma referencia para otro proveedor (o con otro nombre). */}
    {(puedeAgregar || puedeDuplicar) && <div className="lp-grupo-acciones">
      {puedeDuplicar && <button type="button" className="lp-grupo-nueva-sub" onClick={() => setDuplicando(true)} aria-label={`Duplicar ${grupo.nombre}`} title="Duplicar para otro proveedor o con otro nombre">
        <FaCopy aria-hidden="true" /> Duplicar</button>}
      {puedeAgregar && <button type="button" className="lp-grupo-nueva-sub" onClick={() => setAgregando(true)} aria-label={`Nueva subcategoría en ${grupo.nombre}`}>
        <FaPlus aria-hidden="true" /> Subcategoría</button>}
    </div>}
    {agregando && <AgregarSubcategoria grupo={grupo} visibles={filasSub.flatMap(f => f.ids)} notify={notify} onClose={() => setAgregando(false)} />}
    {duplicando && <DuplicarReferencia referencias={grupo.referencias} notify={notify} onClose={() => setDuplicando(false)}
      onDuplicada={ref => { setDuplicando(false); onDuplicada?.(ref); }} />}
    <button type="button" className="lp-grupo-cabecera" onClick={cambiar} aria-expanded={abierto} aria-label={`${abierto ? 'Contraer' : 'Expandir'} ${modo === 'referencia' ? 'referencia' : 'proveedor'} ${grupo.nombre}`}>
      <FaLayerGroup aria-hidden="true" /><strong>{modo === 'referencia' ? `Referencia · ${grupo.nombre}` : grupo.nombre}</strong>
      <span>{modo === 'referencia' ? `${subcategorias} ${subcategorias === 1 ? 'subcategoría' : 'subcategorías'} · ${proveedores <= 3 ? nombresProveedores.join(', ') : `${proveedores} proveedores`}` : `${grupo.referencias.length} referencias`}</span>
      {abierto ? <FaChevronUp aria-hidden="true" /> : <FaChevronDown aria-hidden="true" />}
    </button>
    {montado && <div className="lp-grupo-contenido" hidden={!abierto}>{children}</div>}
  </section>;
}

function LineasTab({ notify }) {
  const queryClient = useQueryClient();
  const contenedor = useRef(null);
  const [agrupacion, setAgrupacion] = useState('referencia');
  const [categoriaId, setCategoriaId] = useState('');
  const [search, setSearch] = useState('');
  const [estado, setEstado] = useState('todas');
  const [configurando, setConfigurando] = useState(() => new Set());
  const iniciarConfiguracion = useCallback(id => setConfigurando(actual => new Set([...actual, id])), []);
  const [editing, setEditing] = useState(null);
  const [agrupando, setAgrupando] = useState(null);
  const [nuevaReferencia, setNuevaReferencia] = useState(false);
  const [nuevaSubcategoria, setNuevaSubcategoria] = useState(false);
  const [duplicada, setDuplicada] = useState(null);
  const hasPermission = usePermissions();
  const { data: categorias = [] } = useQuery({ queryKey: ['lp-categorias'], queryFn: getCategorias });
  const { data: grupos = [] } = useQuery({ queryKey: ['lp-grupos'], queryFn: getGruposTela });
  const { data: multiplicadores = [] } = useQuery({ queryKey: ['lp-multiplicadores'], queryFn: getMultiplicadores });
  const { data: referencias = [], isLoading, isError, refetch } = useQuery({ queryKey: ['lp-referencias'], queryFn: getReferenciasPrecios });
  const saveMutation = useMutation({
    mutationFn: ({ id, ...data }) => updateLinea(id, data),
    onSuccess: data => {
      actualizarLineaEnCache(queryClient, data.id, () => data);
      invalidarListaPrecios(queryClient, data.id);
      setEditing(null);
      notify('Configuración de precios guardada.', 'success');
    },
    onError: err => notify(mensajeDeError(err, 'No se pudo guardar la configuración.'), 'error'),
  });
  const { reset: resetGuardar } = saveMutation;
  const editarLinea = useCallback(l => { resetGuardar(); setEditing(l); }, [resetGuardar]);
  const consulta = normalizarBusqueda(search).split(/\s+/).filter(Boolean);
  const visibles = referencias.filter(r => (configurando.has(r.id) || estado === 'todas' || (estado === 'configuradas' ? !!r.linea : !r.linea))
    && (!categoriaId || r.categorias?.some(c => String(c.id) === categoriaId) || r.subcategorias?.some(s => String(s.categoria) === categoriaId))
    && consulta.every(p => normalizarBusqueda([r.nombre, r.proveedor_nombre, ...(r.categorias || []).map(c => c.nombre), ...(r.subcategorias || []).map(s => s.nombre), ...(r.linea?.variantes || []).map(v => v.nombre)].join(' ')).includes(p)));
  const configuradas = referencias.filter(r => r.linea).length;
  const agrupadas = useMemo(() => agruparReferencias(visibles, agrupacion), [visibles, agrupacion]);
  const gruposCompletos = useMemo(() => agruparReferencias(referencias, 'referencia'), [referencias]);
  const cambiarVista = accion => {
    if (contenedor.current?.querySelector('[data-estado="error"], [data-estado="pendiente"], [data-estado="guardando"]')) {
      notify('Confirma o corrige los campos pendientes antes de cambiar la vista.', 'warning'); return;
    }
    accion();
  };
  return <div ref={contenedor}>
    <p className="lp-ref-explicacion">Configura los costos de las subcategorías de cada referencia y proveedor.</p>
    <div className="lp-tab-toolbar">
      <div className="v-search-pill lp-lineas-search"><FaSearch /><input type="search" aria-label="Buscar referencia, proveedor o medida" placeholder="Referencia, proveedor o medida…" value={search} onChange={e => cambiarVista(() => setSearch(e.target.value))} />
        {search && <button type="button" aria-label="Limpiar búsqueda" className="lp-search-clear" onClick={() => cambiarVista(() => setSearch(''))}><FaTimes /></button>}</div>
      <label className="v-select-pill"><span>Agrupar por</span><select aria-label="Agrupar por" value={agrupacion} onChange={e => cambiarVista(() => setAgrupacion(e.target.value))}><option value="referencia">Referencia</option><option value="proveedor">Proveedor</option></select></label>
      <label className="v-select-pill"><span>Categoría</span><select aria-label="Filtrar categoría" value={categoriaId} onChange={e => cambiarVista(() => setCategoriaId(e.target.value))}><option value="">Todas</option>{categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></label>
      {agrupacion === 'proveedor' && <Button size="sm" variant="secondary" icon={FaLayerGroup} onClick={() => cambiarVista(() => setAgrupando({ grupo: null }))}>Crear agrupación</Button>}
      {(hasPermission('EDITAR_LISTA_PRECIOS') || hasPermission('ADMINISTRAR_REFERENCIAS')) && <Button size="sm" variant="secondary" icon={FaPlus} onClick={() => setNuevaSubcategoria(true)}>Nueva subcategoría</Button>}
      {hasPermission('ADMINISTRAR_REFERENCIAS') && <Button size="sm" icon={FaPlus} onClick={() => setNuevaReferencia(true)}>Nueva referencia</Button>}
    </div>
    {nuevaSubcategoria && <AgregarSubcategoria grupos={gruposCompletos} categoriaInicial={categoriaId} notify={notify} onClose={() => setNuevaSubcategoria(false)} />}
    {/* La referencia nueva queda a la vista: búsqueda con su nombre y sin filtros que la oculten. */}
    {nuevaReferencia && <NuevaReferencia notify={notify} onClose={() => setNuevaReferencia(false)}
      onCreada={ref => { setNuevaReferencia(false); cambiarVista(() => { setAgrupacion('referencia'); setCategoriaId(''); setEstado('todas'); setSearch(ref.nombre); }); }} />}
    <div className="lp-ref-filtros" role="group" aria-label="Referencias con o sin precios">
      {[['todas', 'Todas', referencias.length], ['configuradas', 'Con precios', configuradas], ['pendientes', 'Sin precios', referencias.length - configuradas]].map(([id, nombre, n]) => <button type="button" key={id} aria-pressed={estado === id} onClick={() => cambiarVista(() => { setEstado(id); setConfigurando(new Set()); })}>{nombre} <span>{n}</span></button>)}
    </div>
    {isLoading ? <div className="lp-loading">Cargando referencias…</div> : isError ? <ErrorState message="No se pudieron cargar las referencias." onRetry={refetch} />
      : !visibles.length ? <EmptyState title="Sin referencias para mostrar" message="Ajusta la búsqueda o los filtros. Los productos se administran en Referencias." />
        : <div className="lp-lineas-list">{agrupadas.map(g => <GrupoReferencias key={`${agrupacion}-${g.clave}`} grupo={g} modo={agrupacion} busqueda={search} notify={notify}
          onDuplicada={ref => cambiarVista(() => { setCategoriaId(''); setEstado('todas'); setSearch(ref.nombre); setDuplicada(ref.id); })}>
          {agrupacion === 'referencia' ? <ReferenciaUnificada grupo={g} preferida={duplicada} notify={notify} onConfigurar={iniciarConfiguracion} onEdit={editarLinea} onAgrupar={grupo => setAgrupando({ grupo })}
            renderVariante={props => <VarianteEditor key={`${props.linea.id}-${props.variante.id}`} {...props} grupos={grupos} multiplicadores={multiplicadores} notify={notify} />}
            renderOpciones={linea => <EspecialesLinea linea={linea} grupos={grupos} multiplicadores={multiplicadores} notify={notify} />} />
            : g.referencias.map(r => <ReferenciaPreciosRow key={r.id} referencia={r} grupos={grupos} categorias={categorias} multiplicadores={multiplicadores} onConfigurar={iniciarConfiguracion} onEdit={editarLinea} notify={notify} />)}
        </GrupoReferencias>)}</div>}
    {agrupando && <NuevaAgrupacionModal grupo={agrupando.grupo} grupos={gruposCompletos} categorias={categorias} general={multiplicadores.find(m => m.es_general)?.valor} notify={notify} onClose={() => setAgrupando(null)} />}
    <LineaFormModal isOpen={!!editing} onClose={() => setEditing(null)} linea={editing} isLoading={saveMutation.isPending} onSave={data => saveMutation.mutate(data)} notify={notify}
      error={saveMutation.isError ? mensajeDeError(saveMutation.error, 'No se pudo guardar la configuración.') : ''} />
  </div>;
}

// ─── Page ───────────────────────────────────────────────────────────────────

function ListaPreciosAdminPage() {
  const [activeTab, setActiveTab] = useState(pestanaGuardada);
  const cambiarPestana = (id) => {
    setActiveTab(id);
    try { sessionStorage.setItem(CLAVE_PESTANA, id); } catch { /* sin almacenamiento: solo no se recuerda */ }
  };
  const [notification, setNotification] = useState({ message: '', type: '' });
  const notify = useCallback((message, type = 'success') => setNotification({ message, type }), []);

  return (
    <div className="ds-page lp-admin-page ds-fade-in">
      <AppNotification message={notification.message} type={notification.type} onClose={() => setNotification({ message: '', type: '' })} />
      <PageHeader icon={FaTags} title="Administrar Lista de Precios" subtitle="Precios vinculados a tus referencias y proveedores" />
      <PestanasAdmin activa={activeTab} onCambiar={cambiarPestana} />
      <div key={activeTab} id="lp-admin-panel" role="tabpanel" aria-labelledby={`lp-tab-${activeTab}`} className="lp-admin-panel">
        {activeTab === 'multiplicadores' && <MultiplicadoresTab notify={notify} />}
        {activeTab === 'matriz' && <MatrizTab notify={notify} />}
        {activeTab === 'lineas' && <LineasTab notify={notify} />}
      </div>
    </div>
  );
}

export default ListaPreciosAdminPage;
