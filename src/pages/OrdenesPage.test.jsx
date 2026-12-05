import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import API from '../services/api';
import OrdenesPage from './OrdenesPage';

vi.mock('../services/api', () => ({ default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() } }));
vi.mock('../AppContext', async () => {
  const React = await import('react');
  return {
    AppContext: React.createContext({
      usuario: { id: 9, role: 'administrador' },
      proveedores: [{ id: 1, nombre_empresa: 'Muebles Uno ficticio' }, { id: 2, nombre_empresa: 'Muebles Dos ficticio' }],
    }),
    usePermissions: () => codigo => codigo === 'VER_TODAS_ORDENES',
  };
});

const ORDENES = [
  { id: 501, proveedor: 1, proveedor_nombre: 'Muebles Uno ficticio', vendedor: 'Ana', venta: 7001, estado: 'en_proceso', tela: 'Sin tela' },
  { id: 502, proveedor: 2, proveedor_nombre: 'Muebles Dos ficticio', vendedor: 'Beto', venta: 7002, estado: 'en_proceso', tela: 'Sin tela' },
];
const VENDEDOR_ID = { 1: 'Ana', 2: 'Beto' };

const fila = op => screen.queryAllByText(op).length > 0;
const ultimaConsulta = () => API.get.mock.calls.filter(([url]) => url === '/listar-pedidos/').at(-1)[1].params;

beforeEach(() => {
  vi.clearAllMocks();
  API.get.mockImplementation(async (url, cfg) => {
    if (url === 'vendedores/') return { data: [{ id: 1, first_name: 'Ana' }, { id: 2, first_name: 'Beto' }] };
    const ids = cfg?.params?.id_vendedor?.split(',').map(Number);
    return { data: { results: ORDENES.filter(o => !ids || ids.some(id => VENDEDOR_ID[id] === o.vendedor)) } };
  });
});

describe('Filtros de Órdenes de pedido (2026-12-05)', () => {
  it('«Ninguno» en vendedor desmarca para elegir uno, sin vaciar la tabla ni la lista', async () => {
    render(<MemoryRouter><OrdenesPage /></MemoryRouter>);
    expect((await screen.findAllByText('#502')).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /Vendedor: Todos/ }));
    const lista = () => screen.getByText('Filtrar Vendedor').closest('.v-multi-select-popover');
    await waitFor(() => expect(within(lista()).getAllByRole('checkbox')).toHaveLength(2));
    fireEvent.click(within(lista()).getByRole('button', { name: 'Todos' }));
    fireEvent.click(within(lista()).getByRole('button', { name: 'Ninguno' }));

    expect(within(lista()).getAllByRole('checkbox').every(c => !c.checked)).toBe(true);
    expect(screen.getByRole('button', { name: /Vendedor: Todos/ })).toBeInTheDocument();
    expect(fila('#501')).toBe(true);
    expect(fila('#502')).toBe(true);
    expect(ultimaConsulta().id_vendedor).toBeUndefined();

    fireEvent.click(within(lista()).getByLabelText('Ana'));
    await waitFor(() => expect(ultimaConsulta().id_vendedor).toBe('1'));
    await waitFor(() => expect(fila('#502')).toBe(false));
    expect(fila('#501')).toBe(true);
    // Beto sigue en la lista para poder sumarlo.
    expect(within(lista()).getByLabelText('Beto')).not.toBeChecked();
    expect(screen.getByRole('button', { name: /Vendedores \(1\)/ })).toBeInTheDocument();
  });

  it('sin proveedores ni estados marcados se ven todos', async () => {
    render(<MemoryRouter><OrdenesPage /></MemoryRouter>);
    await screen.findAllByText('#502');
    expect(ultimaConsulta()).toMatchObject({ estado: 'en_proceso' });
    expect(ultimaConsulta().id_proveedor).toBeUndefined();

    fireEvent.click(screen.getByRole('button', { name: /Estado: En proceso/ }));
    fireEvent.click(screen.getByLabelText('En proceso'));
    await waitFor(() => expect(ultimaConsulta().estado).toBeUndefined());
    expect(screen.getByRole('button', { name: /Estado: Todos/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Proveedor: Todos/ }));
    fireEvent.click(screen.getByLabelText('Muebles Dos ficticio'));
    await waitFor(() => expect(ultimaConsulta().id_proveedor).toBe('2'));
    fireEvent.click(screen.getByLabelText('Muebles Dos ficticio'));
    await waitFor(() => expect(ultimaConsulta().id_proveedor).toBeUndefined());
    await waitFor(() => expect(fila('#501') && fila('#502')).toBe(true));
  });
});
