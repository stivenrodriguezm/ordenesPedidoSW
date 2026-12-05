import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import API from '../services/api';
import AnexoVenta from './AnexoVenta';
import { _reiniciarCacheImpresoras } from './impresion/impresoras';
import { imprimirPdf } from './impresion/imprimirPdf';

vi.mock('../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('./impresion/imprimirPdf', () => ({ imprimirPdf: vi.fn() }));

const RICOH = { id: 1, nombre: 'Ricoh SP 3710SF', ubicacion: 'Oficina principal', en_linea: true, ultima_conexion: null };
const VENTA = { id: 2775, estado: 'pendiente', tiene_anexo: false };

const abrirMenu = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Anexo' }));
  return screen.findByRole('dialog', { name: '¿Dónde imprimir?' });
};

beforeEach(() => {
  vi.resetAllMocks();
  _reiniciarCacheImpresoras();
  try { localStorage.clear(); } catch { /* sin almacenamiento */ }
  API.get.mockResolvedValue({ data: [RICOH] });
});
afterEach(() => vi.useRealTimers());

describe('Anexo a compra en la venta expandida (2026-12-05)', () => {
  it('es un botón discreto; «Anexo impreso» solo si la venta ya tiene uno', () => {
    const { rerender } = render(<AnexoVenta venta={VENTA} />);
    expect(screen.getByRole('button', { name: 'Anexo' })).toBeEnabled();
    expect(screen.queryByText('Anexo impreso')).toBeNull();
    rerender(<AnexoVenta venta={{ ...VENTA, tiene_anexo: true }} />);
    expect(screen.getByText('Anexo impreso')).toBeInTheDocument();
    rerender(<AnexoVenta venta={{ ...VENTA, estado: 'anulada' }} />);
    expect(screen.getByRole('button', { name: 'Anexo' })).toBeDisabled();
  });

  it('en esta computadora pide el PDF al servidor, lo imprime y marca la venta', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    API.post.mockResolvedValue({ data: { id: 2775, tiene_anexo: true, pdf: 'JVBERi0=' } });
    const onImpreso = vi.fn();
    render(<AnexoVenta venta={VENTA} onImpreso={onImpreso} />);
    const menu = await abrirMenu();
    expect(menu).toHaveTextContent('Anexo a compra No. 2775 · hoja carta · 2 páginas · 2 copias');
    fireEvent.click(screen.getByRole('button', { name: /En esta computadora/ }));
    await act(async () => { vi.runAllTimers(); });
    expect(API.post).toHaveBeenCalledWith('/ventas/2775/anexo/');
    expect(imprimirPdf).toHaveBeenCalledWith('JVBERi0=');
    expect(onImpreso).toHaveBeenCalledWith(2775);
  });

  it('en la oficina manda la venta, no un HTML, y la Ricoh saca dos copias sin preguntar', async () => {
    API.post.mockResolvedValue({ data: { id: 9, estado: 'pendiente', estado_nombre: 'En cola', titulo: 'Anexo a compra No. 2775', copias: 2, impresora: 1, en_linea: true } });
    const onImpreso = vi.fn();
    render(<AnexoVenta venta={VENTA} onImpreso={onImpreso} />);
    await abrirMenu();
    expect(screen.queryByLabelText('Copias en la oficina')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /En la oficina · Ricoh SP 3710SF/ }));
    expect(await screen.findByText('En cola')).toBeInTheDocument();
    expect(API.post).toHaveBeenCalledTimes(1);
    expect(API.post).toHaveBeenCalledWith('/ventas/2775/anexo/imprimir/', { impresora: 1 });
    expect(screen.getByRole('status')).toHaveTextContent('2 copias');
    expect(onImpreso).toHaveBeenCalledWith(2775);
  });

  it('si la oficina tiene un agente viejo, lo dice y no marca la venta', async () => {
    API.post.mockRejectedValue({ response: { status: 409, data: { error: 'Actualiza el agente de la oficina para imprimir anexos.' } } });
    const onImpreso = vi.fn();
    render(<AnexoVenta venta={VENTA} onImpreso={onImpreso} />);
    await abrirMenu();
    fireEvent.click(await screen.findByRole('button', { name: /En la oficina · Ricoh SP 3710SF/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Actualiza el agente');
    expect(onImpreso).not.toHaveBeenCalled();
  });
});
