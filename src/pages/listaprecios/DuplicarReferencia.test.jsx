import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import API from '../../services/api';
import { AppContext } from '../../AppContext';
import DuplicarReferencia from './DuplicarReferencia';

vi.mock('../../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const SANTORINI = { id: 5, nombre: 'Santorini', proveedor: 7, proveedor_nombre: 'T&C' };
const montar = (props = {}) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AppContext.Provider value={{ proveedores: [{ id: 7, nombre_empresa: 'T&C' }, { id: 9, nombre_empresa: 'Gerardo Urrea' }], fetchProveedores: vi.fn() }}>
      <DuplicarReferencia referencias={[SANTORINI]} notify={vi.fn()} onClose={vi.fn()} {...props} />
    </AppContext.Provider>
  </QueryClientProvider>,
);

beforeEach(() => {
  vi.resetAllMocks();
  API.get.mockResolvedValue({ data: { subcategorias: 4, fichas: 4, agrupaciones: ['Juego de sala'], copia_precios: true } });
  API.post.mockResolvedValue({ data: { referencia: { id: 50, nombre: 'Santorini', proveedor: 9 }, subcategorias: 3, fichas: 3, avisos: [] } });
});

describe('Duplicar referencia (2026-12-03)', () => {
  it('copia la referencia al nuevo proveedor y explica qué se copia y que la original no cambia', async () => {
    const notify = vi.fn(), onDuplicada = vi.fn();
    montar({ notify, onDuplicada });
    expect(API.get).toHaveBeenCalledWith('/referencias/5/duplicar/', expect.anything());
    expect(screen.getByLabelText('Nombre')).toHaveValue('Santorini');
    fireEvent.change(screen.getByLabelText('Proveedor de la copia'), { target: { value: '9' } });
    const copia = await screen.findByRole('region', { name: 'Qué se copia' });
    await waitFor(() => expect(copia).toHaveTextContent('Sus categorías y sus 3 subcategorías, en el mismo orden.'));
    expect(copia).toHaveTextContent('Su lista de precios igual: costos, consumos de tela, cargos, opcionales y lo publicado. Si Gerardo Urrea cobra distinto, cambias el costo después.');
    expect(copia).toHaveTextContent('La agrupación «Juego de sala» no se copia');
    expect(screen.getByText(/de T&C queda igual: sus pedidos, facturas, inventario y ventas no cambian/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }));
    await waitFor(() => expect(API.post).toHaveBeenCalledWith('/referencias/5/duplicar/', { proveedor: 9, nombre: 'Santorini' }));
    await waitFor(() => expect(onDuplicada).toHaveBeenCalledWith({ id: 50, nombre: 'Santorini', proveedor: 9 }));
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('«Santorini» de Gerardo Urrea quedó creada con 3 subcategorías y la misma lista de precios, con sus costos y publicación.'), 'success');
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('Santorini de T&C sigue publicada: si ya no se vende, quítale la publicación'), 'success');
  });

  it('con otro nombre sí copia las agrupaciones', async () => {
    montar();
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Santorini II' } });
    const copia = await screen.findByRole('region', { name: 'Qué se copia' });
    await waitFor(() => expect(copia).toHaveTextContent('sus 4 subcategorías'));
    expect(copia).not.toHaveTextContent('no se copia');
  });

  it('sin permiso de la lista de precios no promete copiarla', async () => {
    API.get.mockResolvedValue({ data: { subcategorias: 1, fichas: 1, agrupaciones: [], copia_precios: false } });
    montar();
    const copia = await screen.findByRole('region', { name: 'Qué se copia' });
    await waitFor(() => expect(copia).toHaveTextContent('Sus categorías y su subcategoría'));
    expect(copia).not.toHaveTextContent('lista de precios');
  });

  it('pide el proveedor y muestra lo que responde el servidor', async () => {
    montar();
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Elige el proveedor de la copia.');
    expect(API.post).not.toHaveBeenCalled();
    API.post.mockRejectedValue({ response: { status: 400, data: { proveedor: ['T&C ya tiene la referencia «Santorini».'] } } });
    fireEvent.change(screen.getByLabelText('Proveedor de la copia'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('T&C ya tiene la referencia «Santorini».');
  });

  it('en un grupo con varios proveedores propone la más completa y se puede elegir otra', async () => {
    const conCostos = { ...SANTORINI, id: 4, proveedor_nombre: 'Muebles Sur', linea: { variantes: [{ costo_confirmado: true }] } };
    montar({ referencias: [{ ...SANTORINI, linea: { variantes: [{ costo_confirmado: false }] } }, conCostos] });
    expect(screen.getByLabelText('Copiar la de')).toHaveValue('4');
    fireEvent.change(screen.getByLabelText('Copiar la de'), { target: { value: '5' } });
    await waitFor(() => expect(API.get).toHaveBeenCalledWith('/referencias/5/duplicar/', expect.anything()));
    expect(screen.getByText(/de T&C queda igual/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Copiar la de'), { target: { value: '4' } });
    expect(screen.getByText(/de Muebles Sur queda igual/)).toBeInTheDocument();
  });
});
