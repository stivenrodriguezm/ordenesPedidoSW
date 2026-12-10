// Recibo de caja para llenar a mano (2026-12-07): el documento que se imprime, aquí o en la
// Ricoh de la oficina. Una hoja carta con el recibo dos veces (original y copia) y el número
// que dio la plataforma al imprimirla, a nombre del asesor que la pidió.
import css from './ReciboImpreso.css?raw';

const MEDIOS = ['Efectivo', 'Davivienda', 'Bancolombia', 'Bold', 'Datáfono Lottus'];

const escapar = (texto) => String(texto ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export const fechaCorta = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const mes = d.toLocaleString('es-CO', { month: 'short', timeZone: 'America/Bogota' }).replace('.', '');
  const dia = d.toLocaleString('es-CO', { day: '2-digit', timeZone: 'America/Bogota' });
  const anio = d.toLocaleString('es-CO', { year: 'numeric', timeZone: 'America/Bogota' });
  return `${dia}-${mes}-${anio}`;
};

// (2026-12-10) La hoja nueva se ve sin número: el número se asigna al imprimir.
export const tituloReciboImpreso = (hoja) => (hoja.numero ? `Recibo de caja No. ${hoja.numero}` : 'Recibo de caja para llenar a mano');

const numeroDe = (hoja) => (hoja.numero ? escapar(hoja.numero) : '———');

const campo = (etiqueta, clase = '') => `<div class="rci-campo ${clase}"><span class="rci-etiqueta">${etiqueta}</span><span class="rci-linea"></span></div>`;

function recibo(hoja, copia) {
  const asesor = escapar(hoja.usuario_nombre || 'Asesor');
  const telefono = hoja.usuario_telefono ? ` · Tel. ${escapar(hoja.usuario_telefono)}` : '';
  const medios = MEDIOS.map(m => `<div class="rci-medio"><span class="rci-casilla"></span>${m}<span class="rci-pesos">$</span><span class="rci-linea"></span></div>`).join('')
    + '<div class="rci-medio"><span class="rci-casilla"></span>Otro<span class="rci-linea"></span><span class="rci-pesos">$</span><span class="rci-linea"></span></div>';
  return `<section class="rci">
  <header class="rci-header">
    <div class="rci-marca">
      <div class="rci-logo">LOTTUS</div>
      <div>
        <div class="rci-titulo">Recibo de caja</div>
        <div class="rci-empresa">Bogotá D.C. · Tel. (601) 761-9348 · www.muebleslottus.com</div>
      </div>
    </div>
    <div class="rci-numero"><strong>No. ${numeroDe(hoja)}</strong><span class="rci-copia">${copia}</span></div>
  </header>
  <div class="rci-fila">
    <div class="rci-campo rci-campo--fijo"><span class="rci-etiqueta">Fecha</span>
      <span class="rci-fecha"><span></span><i class="rci-sep">/</i><span></span><i class="rci-sep">/</i><span class="rci-anio"></span></span>
    </div>
    ${campo('Venta (O.C.) No.')}
  </div>
  <div class="rci-fila">${campo('Recibimos de')}${campo('C.C. / NIT', 'rci-campo--doc')}</div>
  <div class="rci-fila">
    ${campo('La suma de (en letras)')}
    <div class="rci-total"><span class="rci-etiqueta">Total</span><b>$</b><span class="rci-linea"></span></div>
  </div>
  <div>
    <div class="rci-etiqueta rci-medios-titulo">Medio de pago</div>
    <div class="rci-medios">${medios}</div>
  </div>
  <div class="rci-fila">${campo('Observaciones')}</div>
  <div class="rci-firmas">
    <div class="rci-firma"><b>Recibió: ${asesor}</b><small>Asesor Lottus${telefono}</small></div>
    <div class="rci-firma"><b>Firma del cliente</b><small>C.C. / NIT</small></div>
  </div>
  <footer class="rci-pie">
    Recibo No. ${numeroDe(hoja)} expedido por la plataforma Lottus a nombre de ${asesor} el ${fechaCorta(hoja.creado_en)}.
    Se registra en la plataforma con este mismo número. Los pagos por transferencia, Bold o datáfono quedan sujetos a confirmación.
  </footer>
</section>`;
}

/** HTML completo de la hoja, el mismo para la vista previa, esta computadora y la oficina. */
export function documentoReciboImpreso(hoja) {
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8" />
<title>${escapar(tituloReciboImpreso(hoja))}</title>
<link href="https://fonts.googleapis.com/css2?family=Audiowide&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body><main class="rci-hoja">${recibo(hoja, 'Original · Cliente')}${recibo(hoja, 'Copia · Lottus')}</main></body>
</html>`;
}
