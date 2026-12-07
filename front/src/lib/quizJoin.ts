/**
 * Entrada em quiz ao vivo pelo PIN.
 *
 * O link (e o QR code) aponta para /entrar?codigo=PIN, que entra pelo
 * endpoint join-by-code — funciona para qualquer usuário logado, mesmo
 * quem não foi convidado. O link /meus-quizzes/{id} só serve para quem
 * já tem convite.
 */

export const PIN_LENGTH = 6;

/** Mantém só dígitos e corta no tamanho do PIN. */
export function normalizePin(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '').slice(0, PIN_LENGTH);
}

export function isValidPin(value: string | null | undefined): boolean {
  return normalizePin(value).length === PIN_LENGTH;
}

/** Caminho relativo de entrada pelo PIN (usado no QR code e nos convites). */
export function joinPath(pin: string): string {
  return `/entrar?codigo=${encodeURIComponent(normalizePin(pin))}`;
}

/** URL absoluta de entrada pelo PIN, no domínio em que o app está aberto. */
export function joinUrl(pin: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}${joinPath(pin)}`;
}
