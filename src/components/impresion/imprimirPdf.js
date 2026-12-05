// Imprimir en esta computadora un PDF que arma el servidor (2026-12-05, anexo a compra).
// En Chrome, Edge y Firefox se carga en un marco oculto y se abre el diálogo de impresión,
// sin salir de la plataforma. Safari (Mac, iPhone, iPad) no imprime un PDF desde un marco:
// ahí se abre en una pestaña para imprimirlo desde su visor.

let marcoAnterior = null;

const esSafari = () => {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    || (/Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|Android/.test(ua));
};

/**
 * base64: el PDF tal como lo envía el servidor.
 * Devuelve null si ya se abrió para imprimir, o la dirección del PDF si el navegador bloqueó
 * la pestaña: quien llama ofrece un enlace para abrirlo con un clic.
 */
export function imprimirPdf(base64) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  // La dirección vive un rato: el diálogo de impresión o la pestaña la siguen usando.
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  if (esSafari()) return window.open(url, '_blank') ? null : url;

  marcoAnterior?.remove();
  const marco = document.createElement('iframe');
  marco.title = 'Documento para imprimir';
  marco.setAttribute('aria-hidden', 'true');
  marco.tabIndex = -1;
  Object.assign(marco.style, { position: 'absolute', visibility: 'hidden', width: '0', height: '0', border: '0' });
  marco.onload = () => {
    try {
      marco.contentWindow.focus();
      marco.contentWindow.print();
    } catch {
      window.open(url, '_blank');
    }
  };
  marco.src = url;
  document.body.appendChild(marco);
  marcoAnterior = marco;
  return null;
}
