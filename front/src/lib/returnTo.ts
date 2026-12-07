/**
 * Guarda a página que o usuário tentou abrir sem estar logado (ex.: o link do
 * QR code /entrar?codigo=123456) para voltar a ela depois do login — inclusive
 * no login com Google, que passa por /auth/callback.
 */

const KEY = 'nexusia:return_to';
const TTL_MS = 30 * 60 * 1000; // 30 min

/** Só aceita caminhos internos (evita open redirect). */
function isSafePath(path: unknown): path is string {
  return (
    typeof path === 'string'
    && path.startsWith('/')
    && !path.startsWith('//')
    && !path.startsWith('/\\')
    && !path.startsWith('/login')
    && !path.startsWith('/auth/')
  );
}

export function saveReturnTo(path: string): void {
  if (!isSafePath(path)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() }));
  } catch {
    /* storage indisponível: segue sem retorno */
  }
}

/** Lê e apaga o destino salvo. Retorna null se não houver, se expirou ou se for inválido. */
export function consumeReturnTo(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    if (!raw) return null;
    const { path, at } = JSON.parse(raw) as { path?: unknown; at?: number };
    if (!isSafePath(path) || typeof at !== 'number' || Date.now() - at > TTL_MS) return null;
    return path;
  } catch {
    return null;
  }
}
