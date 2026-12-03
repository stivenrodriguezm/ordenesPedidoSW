import React from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppContext } from '../AppContext';
import SalesSummaryReport from './SalesSummaryReport';

// La oficina está en Bogotá (UTC−5): de 7 p. m. a medianoche, en UTC ya es el día siguiente.
process.env.TZ = 'America/Bogota';

const formatCurrency = v => `$${Math.round(v).toLocaleString('es-CO')}`;
const venta = (fecha, valor) => ({ id: fecha, fecha_venta: fecha, valor_total: String(valor), abono: '0', saldo: String(valor), estado: 'pendiente', vendedor: 1, sede: 'Lottus 1' });

const ventasHoy = () => screen.getByText('Ventas Hoy').nextSibling.textContent;

const montar = ventas => render(
    <AppContext.Provider value={{ usuario: { id: 1, role: 'administrador', permissions: ['VER_TODAS_VENTAS'] } }}>
        <SalesSummaryReport ventas={ventas} vendedores={[{ id: 1, first_name: 'Victoria' }]} selectedMonthYear="11-2026" formatCurrency={formatCurrency} cuentaParticipante={null} />
    </AppContext.Provider>,
);

afterEach(() => vi.useRealTimers());

describe('Estadísticas de ventas: «Ventas Hoy» (2026-11-24)', () => {
    it('a las 8:30 p. m. de Bogotá sigue mostrando las ventas del día', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-25T01:30:00Z')); // 24-nov 8:30 p. m. en Bogotá
        montar([venta('2026-11-24', 20500000), venta('2026-11-23', 1000000)]);
        expect(ventasHoy()).toBe(formatCurrency(20500000));
    });

    it('a las 11:59 p. m. también, y desde medianoche cuenta el día nuevo', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-11-25T04:59:00Z')); // 24-nov 11:59 p. m.
        const { unmount } = montar([venta('2026-11-24', 20500000)]);
        expect(ventasHoy()).toBe(formatCurrency(20500000));
        unmount();
        vi.setSystemTime(new Date('2026-11-25T05:01:00Z')); // 25-nov 12:01 a. m.
        montar([venta('2026-11-24', 20500000)]);
        expect(ventasHoy()).toBe(formatCurrency(0));
    });
});
