// SSR: usa NEXT_BACKEND_URL (DNS interno Docker) ou NEXT_PUBLIC_API_URL.
// Browser: usa NEXT_PUBLIC_API_URL quando definido (dev local com Docker),
//          ou /api (producao - same-origin com nginx proxy).
export const API = typeof window === 'undefined'
  ? (process.env.NEXT_BACKEND_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api')
  : (process.env.NEXT_PUBLIC_API_URL || '/api');

// Base dos WebSockets (Django Channels), sem barra no fim.
// Com NEXT_PUBLIC_API_URL absoluto (dev local) troca http->ws e tira o /api.
// Vazio (HML/PROD) usa o proprio dominio da pagina: wss:// em HTTPS, para o
// navegador nao bloquear ws:// numa pagina segura.
export function wsBase(): string {
  const api = process.env.NEXT_PUBLIC_API_URL || '';
  if (/^https?:\/\//.test(api)) {
    return api.replace(/^http/, 'ws').replace(/\/api\/?$/, '');
  }
  if (typeof window === 'undefined') return '';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}`;
}
