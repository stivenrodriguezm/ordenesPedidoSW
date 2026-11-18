import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import API from '../../services/api';
import BotonImprimir from './BotonImprimir';
import { _reiniciarCacheImpresoras } from './impresoras';

vi.mock('../../services/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const RICOH = { id: 1, nombre: 'Ricoh SP 3710SF', ubicacion: 'Oficina principal', en_linea: true, ultima_conexion: null };
const DOC = '<!DOCTYPE html><html><head><title>R</title></head><body>Remisión</body></html>';
const EN_COLA = { id: 9, estado: 'pendiente', estado_nombre: 'En cola', titulo: 'Remisión 0001', copias: 1, detalle: '', impresora: 1, en_linea: true };

const montar = ({ imprimirLocal = vi.fn(), paginas } = {}) => {
  render(<BotonImprimir documento={() => DOC} titulo="Remisión 0001" imprimirLocal={imprimirLocal} paginas={paginas} />);
  return imprimirLocal;
};

const abrirMenu = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
  return screen.findByRole('dialog', { name: '¿Dónde imprimir?' });
};

const oficina = () => screen.findByRole('button', { name: /En la oficina · Ricoh SP 3710SF/ });

beforeEach(() => {
  vi.resetAllMocks();
  _reiniciarCacheImpresoras();
  try { localStorage.clear(); } catch { /* sin almacenamiento */ }
});
afterEach(() => vi.useRealTimers());

describe('Botón Imprimir: un solo botón que pregunta dónde (2026-11-18)', () => {
  it('al pulsar Imprimir pregunta dónde y no envía nada por su cuenta', async () => {
    API.get.mockResolvedValue({ data: [RICOH] });
    const local = montar();
    await abrirMenu();
    expect(screen.getByRole('button', { name: /En esta computadora/ })).toBeInTheDocument();
    expect(await oficina()).toHaveTextContent('Lista para imprimir');
    await act(async () => {});
    expect(API.post).not.toHaveBeenCalled();
    expect(local).not.toHaveBeenCalled();
  });

  it('«En esta computadora» abre el diálogo del navegador y no usa la oficina', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    API.get.mockResolvedValue({ data: [RICOH] });
    const local = montar();
    await abrirMenu();
    fireEvent.click(screen.getByRole('button', { name: /En esta computadora/ }));
    await act(async () => { vi.runAllTimers(); });
    expect(local).toHaveBeenCalledTimes(1);
    expect(API.post).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('«En la oficina» envía una vez y sigue el trabajo hasta que se imprime', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    API.get.mockImplementation(url => Promise.resolve({
      data: url === '/impresion/impresoras/' ? [RICOH] : { ...EN_COLA, estado: 'impreso', estado_nombre: 'Impreso' },
    }));
    API.post.mockResolvedValue({ data: EN_COLA });
    const local = montar();
    await abrirMenu();
    fireEvent.change(screen.getByLabelText('Copias en la oficina'), { target: { value: '2' } });
    fireEvent.click(await oficina());
    expect(await screen.findByText('En cola')).toBeInTheDocument();
    const [url, cuerpo] = API.post.mock.calls[0];
    expect(url).toBe('/impresion/trabajos/');
    expect(cuerpo).toMatchObject({ impresora: 1, titulo: 'Remisión 0001', copias: 2 });
    expect(cuerpo.html).toMatch(/<head><base href="[^"]+"><title>R<\/title>/);
    await act(async () => { vi.advanceTimersByTime(3100); });
    expect(await screen.findByText('Impreso')).toBeInTheDocument();
    expect(API.post).toHaveBeenCalledTimes(1);
    expect(local).not.toHaveBeenCalled();
  });

  it('sin computadora de oficina conectada, lo dice y deja imprimir aquí', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    API.get.mockResolvedValue({ data: [] });
    const local = montar();
    await abrirMenu();
    expect(await screen.findByText(/no hay una computadora de la oficina conectada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /En la oficina/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /En esta computadora/ }));
    await act(async () => { vi.runAllTimers(); });
    expect(local).toHaveBeenCalled();
  });

  it('si no se pudo enviar lo dice y se puede volver a elegir la oficina', async () => {
    API.get.mockResolvedValue({ data: [RICOH] });
    API.post.mockRejectedValueOnce({ response: { data: { error: 'La impresora no está disponible.' } } }).mockResolvedValueOnce({ data: EN_COLA });
    montar();
    await abrirMenu();
    fireEvent.click(await oficina());
    expect(await screen.findByRole('alert')).toHaveTextContent('La impresora no está disponible.');
    fireEvent.click(await oficina());
    expect(await screen.findByText('En cola')).toBeInTheDocument();
    expect(API.post).toHaveBeenCalledTimes(2);
  });

  it('muestra si la computadora de la oficina está apagada o no encuentra la Ricoh', async () => {
    API.get.mockResolvedValue({ data: [{ ...RICOH, impresora_encontrada: false }] });
    montar();
    await abrirMenu();
    expect(await oficina()).toHaveTextContent('no encuentra la impresora');
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    _reiniciarCacheImpresoras();
    API.get.mockResolvedValue({ data: [{ ...RICOH, en_linea: false }] });
    await abrirMenu();
    expect(await oficina()).toHaveTextContent('apagada o desconectada');
  });

  it('copias fuera de 1 a 10 no dejan enviar a la oficina', async () => {
    API.get.mockResolvedValue({ data: [RICOH] });
    montar();
    await abrirMenu();
    fireEvent.change(screen.getByLabelText('Copias en la oficina'), { target: { value: '0' } });
    expect(await oficina()).toBeDisabled();
    expect(screen.getByRole('button', { name: /En esta computadora/ })).toBeEnabled();
  });

  it('con varias páginas recuerda marcar la doble cara al imprimir aquí', async () => {
    API.get.mockResolvedValue({ data: [RICOH] });
    montar({ paginas: 3 });
    await abrirMenu();
    expect(screen.getByText(/3 páginas/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /En esta computadora/ })).toHaveTextContent('Imprimir en ambas caras');
  });

  it('el último destino usado queda con el foco', async () => {
    API.get.mockResolvedValue({ data: [RICOH] });
    localStorage.setItem('lottus.impresora', '1');
    _reiniciarCacheImpresoras();
    montar();
    await waitFor(() => expect(API.get).toHaveBeenCalled());
    await act(async () => {});
    await abrirMenu();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /En la oficina/ })));
  });

  const enviar = async (trabajoEnServidor) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    API.get.mockImplementation(url => Promise.resolve({ data: url === '/impresion/impresoras/' ? [RICOH] : trabajoEnServidor }));
    API.post.mockResolvedValue({ data: { ...EN_COLA, titulo: 'CE-1' } });
    montar();
    await abrirMenu();
    fireEvent.click(await oficina());
    await screen.findByText('En cola');
  };

  it('muestra el error del agente cuando la impresora no aparece y ofrece imprimir aquí', async () => {
    await enviar({ id: 9, estado: 'error', estado_nombre: 'Error', titulo: 'CE-1', copias: 1, impresora: 1, detalle: 'La computadora de la oficina no encuentra la impresora. No se imprimió: vuelve a enviarlo.' });
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(screen.getByRole('status')).toHaveTextContent(/No se imprimió: vuelve a enviarlo/);
    expect(document.querySelector('.bi-girando')).toBeNull();
    expect(screen.getByRole('button', { name: 'Listo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir en esta computadora' })).toBeInTheDocument();
  });

  it('a los 2 minutos sin confirmación deja de cargar y lo dice', async () => {
    await enviar({ id: 9, estado: 'enviado', estado_nombre: 'Enviado a la impresora', titulo: 'CE-1', copias: 1, impresora: 1, detalle: '' });
    expect(document.querySelector('.bi-girando')).not.toBeNull();
    // Cada consulta del estado es un paso aparte (cada 3 s), como en el navegador.
    for (let i = 0; i < 42; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(document.querySelector('.bi-girando')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/más de 2 minutos sin imprimirse/);
  });
});
