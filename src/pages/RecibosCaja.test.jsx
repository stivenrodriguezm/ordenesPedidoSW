import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import API from '../services/api';
import { AppContext } from '../AppContext';
import RecibosCaja from './RecibosCaja';

const permisos = { actuales: new Set() };
vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('../AppContext', async () => {
  const React = await import('react');
  return {
    AppContext: React.createContext({ usuario: { role: 'vendedor' } }),
    usePermissions: () => codigo => permisos.actuales.has(codigo),
  };
});
vi.mock('../hooks/useSharedData', () => ({ usePendientesIds: () => ({ data: [555] }) }));
// La compresión real usa canvas (no existe en jsdom): aquí devuelve el mismo archivo.
vi.mock('../utils/comprimirImagen', () => ({ comprimirImagen: vi.fn(async archivo => archivo) }));

const pagina = (usuario = { role: 'vendedor' }) => render(<QueryClientProvider client={new QueryClient()}><AppContext.Provider value={{ usuario }}>
  <MemoryRouter><RecibosCaja /></MemoryRouter></AppContext.Provider></QueryClientProvider>);

const FOTO = 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/recibos_caja/a.jpg';
const recibo = { id: 10100, venta: 555, fecha: '2026-10-28', nota: '', estado: 'Pendiente', metodo_pago: 'Davivienda', valor: '100000',
  pagos: [{ id: 1, metodo_pago: 'Davivienda', valor: '100000', estado: 'Pendiente' }], comprobantes: [{ id: 7, url: FOTO, subido_por_nombre: 'Ana' }] };

const abrirFormulario = async (usuario) => {
  pagina(usuario);
  fireEvent.click(await screen.findByRole('button', { name: /Nuevo/ }));
  return screen.getByRole('dialog', { name: 'Nuevo recibo de caja' });
};

const completarPago = (dialogo) => {
  fireEvent.click(within(dialogo).getByText('Seleccionar Venta...'));
  fireEvent.click(within(dialogo).getByText('Venta #555'));
  fireEvent.change(within(dialogo).getByDisplayValue('Método...'), { target: { value: 'Davivienda' } });
  fireEvent.change(within(dialogo).getByPlaceholderText('0'), { target: { value: '100.000' } });
};

describe('Recibos de caja: número automático y fotos del comprobante', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    permisos.actuales = new Set(['ACCESO_RECIBOS', 'CREAR_RECIBO']);
    API.get.mockImplementation(async url => ({ data: url.includes('siguiente-numero') ? { numero: 10100 } : { results: [recibo], count: 1 } }));
  });

  it('muestra el logo del banco en Davivienda y Bancolombia, y el nombre en los demás medios', async () => {
    const otros = [{ ...recibo, id: 10101, metodo_pago: 'Bancolombia' }, { ...recibo, id: 10102, metodo_pago: 'Efectivo' }];
    API.get.mockResolvedValue({ data: { results: [recibo, ...otros], count: 3 } });
    pagina();
    expect((await screen.findAllByRole('img', { name: 'Davivienda' })).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('img', { name: 'Bancolombia' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('img', { name: 'Efectivo' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Efectivo').length).toBeGreaterThan(0);
  });

  it('abre en Digital (2026-12-07) y crea el recibo con la foto comprimida y subida', async () => {
    API.post.mockImplementation(async url => ({ data: url.includes('comprobantes/subir') ? { ok: true, url: FOTO } : { ...recibo } }));
    const dialogo = await abrirFormulario({ role: 'auxiliar' });
    expect(within(dialogo).getByRole('button', { name: 'Digital' })).toHaveAttribute('aria-pressed', 'true');
    expect(await within(dialogo).findByText('Siguiente: No. 10100 · sin papel')).toBeInTheDocument();
    completarPago(dialogo);
    const archivo = new File(['x'], 'pantallazo.png', { type: 'image/png' });
    fireEvent.change(within(dialogo).getByTestId('fc-archivo'), { target: { files: [archivo] } });
    expect(await within(dialogo).findByAltText('Comprobante de pago')).toBeInTheDocument();
    const [, datos] = API.post.mock.calls.find(([url]) => url === '/recibos-caja/comprobantes/subir/');
    expect(datos.get('imagen')).toBe(archivo);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear Recibo' }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith('/recibos-caja/crear/', expect.objectContaining({
      numero_automatico: true, comprobantes: [FOTO], venta: 555, pagos: [{ metodo_pago: 'Davivienda', valor: 100000 }],
    }), expect.anything()));
    const [, cuerpo] = API.post.mock.calls.find(([url]) => url === '/recibos-caja/crear/');
    expect(cuerpo).not.toHaveProperty('id');
    expect(await screen.findByText('Recibo No. 10100 creado exitosamente.')).toBeInTheDocument();
  });

  it('cualquier usuario crea recibos digitales, sin permisos y sin la opción «En papel»', async () => {
    permisos.actuales = new Set();
    API.post.mockResolvedValue({ data: { ...recibo } });
    const dialogo = await abrirFormulario({ role: 'vendedor' });
    expect(within(dialogo).queryByRole('button', { name: 'En papel' })).not.toBeInTheDocument();
    expect(await within(dialogo).findByText('Siguiente: No. 10100 · sin papel')).toBeInTheDocument();
    completarPago(dialogo);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear Recibo' }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith('/recibos-caja/crear/', expect.objectContaining({ numero_automatico: true, venta: 555 }), expect.anything()));
  });

  it('en papel (administrador o auxiliar) pide el número y solo acepta dígitos', async () => {
    API.post.mockResolvedValue({ data: { ...recibo, id: 4756 } });
    const dialogo = await abrirFormulario({ role: 'administrador' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'En papel' }));
    completarPago(dialogo);
    const crear = within(dialogo).getByRole('button', { name: 'Crear Recibo' });
    expect(crear).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText('No. del recibo en papel'), { target: { value: 'RC-4756' } });
    expect(within(dialogo).getByLabelText('No. del recibo en papel')).toHaveValue('4756');
    fireEvent.click(crear);
    await waitFor(() => expect(API.post).toHaveBeenCalledWith('/recibos-caja/crear/', expect.objectContaining({ id: 4756, comprobantes: [] }), expect.anything()));
  });

  it('muestra las fotos del recibo y deja agregar sin poder quitar (vendedor)', async () => {
    pagina();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Comprobantes del recibo 10100' }))[0]);
    const dialogo = screen.getByRole('dialog', { name: 'Fotos del recibo 10100' });
    // (2026-12-10) Se ve completa y nítida, para leer el pago sin abrirla.
    expect(within(dialogo).getByAltText('Comprobante del recibo 10100')).toHaveAttribute('src', expect.stringContaining('w_1400'));
    expect(within(dialogo).getByRole('link', { name: /Abrir original/ })).toHaveAttribute('href', FOTO);
    expect(within(dialogo).queryByRole('button', { name: 'Quitar esta foto del recibo' })).not.toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: /Agregar otra foto|Adjuntar foto/ })).toBeInTheDocument();
  });
});

describe('Desconfirmar un pago (solo administrador, 2026-11-26)', () => {
  const confirmado = { id: 4843, venta: 2123, fecha: '2026-11-20', nota: '', estado: 'Confirmado', metodo_pago: 'Efectivo', valor: '3000000',
    pagos: [{ id: 1084, metodo_pago: 'Efectivo', valor: '3000000', estado: 'Confirmado' }], comprobantes: [] };
  const conRol = (role) => render(<QueryClientProvider client={new QueryClient()}><AppContext.Provider value={{ usuario: { role } }}>
    <MemoryRouter><RecibosCaja /></MemoryRouter></AppContext.Provider></QueryClientProvider>);
  const editar = async () => {
    fireEvent.click((await screen.findAllByTitle('Editar Recibo'))[0]);
    return screen.getByRole('dialog', { name: 'Editar recibo 4843' });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    permisos.actuales = new Set(['ACCESO_RECIBOS', 'EDITAR_RECIBO', 'APROBAR_RECIBO']);
    API.get.mockResolvedValue({ data: { results: [confirmado], count: 1 } });
  });

  it('pide el motivo, avisa la salida de caja y deja el recibo listo para corregir', async () => {
    API.patch.mockResolvedValue({ data: { recibo: { ...confirmado, estado: 'Pendiente', pagos: [{ ...confirmado.pagos[0], estado: 'Pendiente' }] } } });
    conRol('administrador');
    const dialogo = await editar();
    fireEvent.click(within(dialogo).getByRole('button', { name: /Desconfirmar/ }));
    expect(within(dialogo).getByText(/saldrán de caja con un egreso compensatorio/)).toBeInTheDocument();
    const si = within(dialogo).getByRole('button', { name: 'Sí, desconfirmar' });
    expect(si).toBeDisabled();
    fireEvent.change(within(dialogo).getByLabelText('Motivo para desconfirmar'), { target: { value: 'Quedó en la venta equivocada' } });
    fireEvent.click(si);
    await waitFor(() => expect(API.patch).toHaveBeenCalledWith('/recibos-caja/pagos/1084/desconfirmar/', { motivo: 'Quedó en la venta equivocada' }));
    // La ventana sigue abierta, sin pagos confirmados: la venta ya se puede cambiar.
    const abierto = await screen.findByRole('dialog', { name: 'Editar recibo 4843' });
    await waitFor(() => expect(within(abierto).queryByText('Pagos ya confirmados')).not.toBeInTheDocument());
    expect(within(abierto).queryByText(/Bloqueada/)).not.toBeInTheDocument();
  });

  it('otros roles no ven la opción', async () => {
    conRol('auxiliar');
    const dialogo = await editar();
    expect(within(dialogo).queryByRole('button', { name: /Desconfirmar/ })).not.toBeInTheDocument();
  });
});

describe('Recibos impresos para llenar a mano (2026-12-07)', () => {
  const hoja = { numero: 10123, estado: 'pendiente', usuario: 7, usuario_nombre: 'Ana <Ruiz>', usuario_telefono: '300 123 4567', creado_en: '2026-12-07T21:30:00Z' };
  const ajena = { ...hoja, numero: 10120, usuario: 9, usuario_nombre: 'Luis Pérez', creado_en: '2026-11-30T15:00:00Z' };
  const conUsuario = (role = 'vendedor') => pagina({ id: 7, role });

  beforeEach(() => {
    vi.clearAllMocks();
    permisos.actuales = new Set(['ACCESO_RECIBOS', 'CREAR_RECIBO']);
    API.get.mockImplementation(async url => ({
      data: url === '/recibos-caja/impresos/' ? [hoja, ajena] : url.includes('siguiente-numero') ? { numero: 10124 } : { results: [], count: 0 },
    }));
  });

  it('la hoja nueva se ve sin número y el número se asigna solo al imprimirla (2026-12-10)', async () => {
    API.post.mockResolvedValue({ data: hoja });
    pagina({ id: 7, role: 'vendedor', first_name: 'Ana', last_name: '<Ruiz>', telefono: '300 123 4567' });
    fireEvent.click(await screen.findByRole('button', { name: /Imprimir RC/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Recibo de caja para llenar a mano' });
    const frame = within(dialogo).getByTitle('Vista previa del recibo');
    const borrador = frame.getAttribute('srcdoc');
    expect(borrador).toContain('No. ———');
    expect(borrador).toContain('Original · Cliente');
    expect(borrador).toContain('Copia · Lottus');
    expect(borrador).toContain('Recibió: Ana &lt;Ruiz&gt;'); // el nombre va escapado
    expect(borrador).not.toContain('<Ruiz>');
    expect(within(dialogo).getByText(/El número se asigna al imprimir/)).toBeInTheDocument();
    expect(API.post).not.toHaveBeenCalled(); // abrirla no gasta ningún número

    const imprimir = vi.fn();
    frame.contentWindow.print = imprimir;
    fireEvent.load(frame);
    const boton = within(dialogo).getByRole('button', { name: 'Imprimir' });
    await waitFor(() => expect(boton).toBeEnabled());
    fireEvent.click(boton);
    fireEvent.click(await screen.findByRole('button', { name: /En esta computadora/ }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith('/recibos-caja/impresos/crear/', {}, { headers: { 'Idempotency-Key': expect.any(String) } }));
    const conNumero = await screen.findByRole('dialog', { name: 'Recibo de caja No. 10123' });
    expect(within(conNumero).getByTitle('Vista previa del recibo').getAttribute('srcdoc')).toContain('No. 10123');
    expect(imprimir).not.toHaveBeenCalled(); // se imprime cuando la hoja ya trae su número
    fireEvent.load(within(conNumero).getByTitle('Vista previa del recibo'));
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));

    // Reimprimir desde la misma ventana usa el mismo número.
    fireEvent.click(within(conNumero).getByRole('button', { name: 'Imprimir' }));
    fireEvent.click(await screen.findByRole('button', { name: /En esta computadora/ }));
    await waitFor(() => expect(imprimir).toHaveBeenCalledTimes(2));
    expect(API.post).toHaveBeenCalledTimes(1);
  });

  it('cerrar la hoja nueva sin imprimir no pide número', async () => {
    conUsuario();
    fireEvent.click(await screen.findByRole('button', { name: /Imprimir RC/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Recibo de caja para llenar a mano' });
    fireEvent.click(within(dialogo).getAllByRole('button', { name: 'Cerrar' }).at(-1));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Recibo de caja para llenar a mano' })).not.toBeInTheDocument());
    expect(API.post).not.toHaveBeenCalled();
  });

  it('el rol vendedor imprime sin «Crear recibo»; otros roles lo necesitan', async () => {
    permisos.actuales = new Set();
    conUsuario('vendedor');
    expect(await screen.findByRole('button', { name: /Imprimir RC/ })).toBeInTheDocument();
    cleanup();
    conUsuario('marketing');
    await screen.findByRole('button', { name: /Nuevo/ });
    expect(screen.queryByRole('button', { name: /Imprimir RC/ })).not.toBeInTheDocument();
  });

  it('el asesor ve sus impresos pero no los digitaliza', async () => {
    conUsuario('vendedor');
    fireEvent.click(await screen.findByRole('button', { name: /Impresos por digitalizar/ }));
    const lista = screen.getByRole('dialog', { name: 'Recibos impresos por digitalizar' });
    expect(within(lista).getByText('No. 10123')).toBeInTheDocument();
    expect(within(lista).queryByRole('button', { name: 'Digitalizar' })).not.toBeInTheDocument();
  });

  it('lista los impresos y el auxiliar digitaliza uno con su número en «En papel»', async () => {
    API.post.mockResolvedValue({ data: { ...recibo, id: 10123, origen: 'impreso' } });
    conUsuario('auxiliar');
    fireEvent.click(await screen.findByRole('button', { name: /Impresos por digitalizar\s*2/ }));
    const lista = screen.getByRole('dialog', { name: 'Recibos impresos por digitalizar' });
    expect(within(lista).getByText('No. 10120')).toBeInTheDocument();
    expect(within(lista).getByText(/Luis Pérez/)).toBeInTheDocument();
    expect(within(lista).getByText(/^Hace \d+ días$/)).toBeInTheDocument(); // la de hace una semana se marca
    // Solo quien la pidió (o quien edita recibos) puede anularla.
    expect(within(lista).getByRole('button', { name: 'Anular el recibo impreso 10123' })).toBeInTheDocument();
    expect(within(lista).queryByRole('button', { name: 'Anular el recibo impreso 10120' })).not.toBeInTheDocument();
    fireEvent.click(within(lista).getAllByRole('button', { name: 'Digitalizar' })[0]);
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo recibo de caja' });
    expect(within(dialogo).getByRole('button', { name: 'En papel' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialogo).getByLabelText('No. del recibo en papel')).toHaveValue('10123');
    expect(within(dialogo).getByRole('button', { name: '10123' })).toHaveAttribute('aria-pressed', 'true'); // atajo a sus impresos
    completarPago(dialogo);
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Crear Recibo' }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith('/recibos-caja/crear/', expect.objectContaining({ id: 10123, venta: 555 }), expect.anything()));
    expect(await screen.findByText('Recibo No. 10123 creado exitosamente.')).toBeInTheDocument();
  });

  it('anular una hoja exige el motivo', async () => {
    API.put.mockResolvedValue({ data: { ...hoja, estado: 'anulado' } });
    conUsuario();
    fireEvent.click(await screen.findByRole('button', { name: /Impresos por digitalizar/ }));
    const lista = screen.getByRole('dialog', { name: 'Recibos impresos por digitalizar' });
    fireEvent.click(within(lista).getByRole('button', { name: 'Anular el recibo impreso 10123' }));
    const anular = within(lista).getByRole('button', { name: 'Anular' });
    expect(anular).toBeDisabled();
    fireEvent.change(within(lista).getByLabelText('Motivo para anular el recibo impreso 10123'), { target: { value: 'Se dañó' } });
    fireEvent.click(anular);
    await waitFor(() => expect(API.put).toHaveBeenCalledWith('/recibos-caja/impresos/10123/anular/', { motivo: 'Se dañó' }));
  });
});
