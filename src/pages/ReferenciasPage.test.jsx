import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import API from '../services/api';
import { AppContext } from '../AppContext';
import ReferenciasPage from './ReferenciasPage';

vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('../AppContext', async () => {
  const React = await import('react');
  return { AppContext: React.createContext({}), usePermissions: () => () => true };
});

const comedor = { id: 1, nombre: 'Comedor' };
// Catálogo grande: las de otras referencias no deben salir como botones (2026-12-10, Qatar).
const catalogo = [
  { id: 10, nombre: 'Mesa de 6p.', categoria: 1 },
  { id: 11, nombre: 'Silla de comedor', categoria: 1 },
  ...Array.from({ length: 40 }, (_, i) => ({ id: 100 + i, nombre: `Pieza ajena ${i}`, categoria: 1 })),
  { id: 200, nombre: 'Sofá 3P Belís', categoria: 1 },
];
const qatar = { id: 114, nombre: 'Qatar', proveedor: 19, categorias: [1], subcategorias: [10], subcategorias_nombres: ['Mesa de 6p.'] };

describe('Formulario de referencia: subcategorías (2026-12-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.setItem('accessToken', 'x');
    API.get.mockImplementation(async (url) => ({
      data: url.includes('/suministros/categorias/') ? [comedor] : url.includes('/suministros/subcategorias/') ? catalogo : [qatar],
    }));
    API.put.mockResolvedValue({ data: qatar });
    render(<QueryClientProvider client={new QueryClient()}>
      <AppContext.Provider value={{ proveedores: [{ id: 19, nombre_empresa: 'Gerardo Urrea' }], fetchProveedores: vi.fn(), usuario: { role: 'administrador' } }}>
        <MemoryRouter><ReferenciasPage /></MemoryRouter>
      </AppContext.Provider>
    </QueryClientProvider>);
  });

  it('muestra solo las de la referencia; las demás se buscan y se agregan una a una', async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Qatar de Gerardo Urrea' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Editar Referencia' });
    await within(dialogo).findByRole('button', { name: 'Quitar Mesa de 6p.' });
    expect(within(dialogo).queryByRole('button', { name: /Pieza ajena/ })).not.toBeInTheDocument();

    fireEvent.change(within(dialogo).getByLabelText('Buscar subcategoría para agregar'), { target: { value: 'sofa belis' } });
    expect(within(dialogo).queryByRole('button', { name: /Sofá 3P Belís/ })).not.toBeInTheDocument(); // busca por texto seguido
    fireEvent.change(within(dialogo).getByLabelText('Buscar subcategoría para agregar'), { target: { value: 'sofa' } });
    fireEvent.click(within(dialogo).getByRole('button', { name: /Sofá 3P Belís/ }));
    expect(within(dialogo).getByRole('button', { name: 'Quitar Sofá 3P Belís' })).toBeInTheDocument();
    expect(within(dialogo).getByText('1 nueva: cada una queda solo para esta referencia.')).toBeInTheDocument();

    fireEvent.change(within(dialogo).getByLabelText('Buscar subcategoría para agregar'), { target: { value: 'pieza' } });
    expect(within(dialogo).getAllByRole('button', { name: /Pieza ajena/ })).toHaveLength(15); // nunca la lista entera

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Quitar Mesa de 6p.' }));
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Guardar Cambios' }));
    await waitFor(() => expect(API.put).toHaveBeenCalledWith('referencias/114/', expect.objectContaining({ subcategorias: [200] })));
  });
});
