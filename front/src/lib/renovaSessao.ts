import { API } from '@/lib/api';

/*
 * Renovação silenciosa da sessão.
 *
 * O access_token (cookie HttpOnly) dura JWT_ACCESS_MINUTES (60 min por padrão) e
 * o refresh_token, 30 dias. Sem renovar, depois de 1 h qualquer chamada voltava
 * 401 e o usuário caía no login no meio do que estava fazendo (ex.: o assistente
 * de criar simulado voltava ao passo 1 ao clicar em "Criar Simulado").
 *
 * Aqui toda chamada à nossa API que voltar 401 tenta POST /accounts/token/refresh/
 * uma vez e repete a chamada original. Só quando a renovação falha é que a
 * sessão é dada como encerrada.
 */

const SEM_RENOVAR = ['/accounts/login/', '/accounts/register/', '/accounts/logout/', '/accounts/token/refresh/'];

function urlDe(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function ehDaNossaApi(url: string): boolean {
  const abs = new URL(url, window.location.href);
  const base = new URL(API, window.location.href);
  return abs.origin === base.origin && abs.pathname.startsWith(base.pathname);
}

let renovando: Promise<boolean> | null = null;

/** Pede um novo access_token; chamadas simultâneas compartilham a mesma renovação. */
function renovar(fetchOriginal: typeof fetch): Promise<boolean> {
  if (!renovando) {
    renovando = fetchOriginal(`${API}/accounts/token/refresh/`, { method: 'POST', credentials: 'include' })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => { setTimeout(() => { renovando = null; }, 0); });
  }
  return renovando;
}

/**
 * Troca window.fetch por uma versão que renova a sessão no 401.
 * `aoExpirar` é chamado quando não dá para renovar (refresh vencido ou revogado).
 * Devolve a função que desfaz a troca.
 */
export function instalarRenovacaoDeSessao(aoExpirar: () => void): () => void {
  const fetchOriginal = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = urlDe(input);
    const tentaRenovar = ehDaNossaApi(url) && !SEM_RENOVAR.some((p) => url.includes(p));
    // Request com corpo só pode ser lido uma vez: guarda uma cópia para repetir.
    const copia = tentaRenovar && input instanceof Request ? input.clone() : null;

    const res = await fetchOriginal(input, init);
    if (res.status !== 401) return res;
    if (!tentaRenovar) {
      if (url.includes('/accounts/token/refresh/')) aoExpirar();
      return res;
    }

    if (await renovar(fetchOriginal)) {
      return fetchOriginal(copia ?? input, init);
    }
    aoExpirar();
    return res;
  };

  return () => { window.fetch = fetchOriginal; };
}
