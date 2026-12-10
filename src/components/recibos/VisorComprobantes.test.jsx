import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VisorComprobantes } from './FotosComprobante';

vi.mock('../../services/api', () => ({ default: { post: vi.fn(), delete: vi.fn() } }));

const foto = (n) => ({ id: n, url: `https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/recibos_caja/${n}.jpg`, subido_por_nombre: 'Ana' });

describe('Visor de comprobantes (2026-12-10)', () => {
  it('muestra una foto grande y completa, y las miniaturas cambian cuál se ve', () => {
    const quitar = vi.fn();
    render(<VisorComprobantes fotos={[foto(1), foto(2)]} onQuitar={quitar} />);
    const grande = screen.getByAltText('Comprobante de pago 1 de 2');
    expect(grande).toHaveAttribute('src', expect.stringContaining('c_limit,w_1400/recibos_caja/1.jpg'));
    expect(screen.getByText('1 de 2 · Subida por Ana')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver el comprobante 2' }));
    expect(screen.getByAltText('Comprobante de pago 2 de 2')).toHaveAttribute('src', expect.stringContaining('/2.jpg'));
    expect(screen.getByRole('button', { name: 'Ver el comprobante 2' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar esta foto del recibo' }));
    expect(quitar).toHaveBeenCalledWith(foto(2));
  });

  it('con una sola foto no muestra miniaturas', () => {
    render(<VisorComprobantes fotos={[foto(1)]} />);
    expect(screen.getByAltText('Comprobante de pago')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ver el comprobante/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Quitar/ })).not.toBeInTheDocument();
  });
});
