/**
 * Mensagem do WhatsApp com link e imagem em qualquer ponto do texto.
 *
 * - Link: basta a URL no meio do texto (o WhatsApp deixa clicável).
 * - Imagem: o marcador `[imagem N]`. O WhatsApp não tem imagem no meio do texto:
 *   cada mensagem tem uma imagem e uma legenda, que fica embaixo da foto. Então,
 *   com uma imagem, vai tudo numa mensagem só (imagem + texto inteiro como
 *   legenda). Com várias, vai uma mensagem por imagem: o texto antes da primeira
 *   entra na legenda dela, e o texto depois de cada imagem é a legenda dela.
 *
 * Mesmas regras de `build_message_parts` no backend (whatsapp/services.py).
 */

export const IMAGE_TOKEN_RE = /\[imagem\s+(\d+)\]/gi;
export const CAPTION_MAX = 4096;

const join = (...texts: string[]) => texts.filter(Boolean).join('\n\n');
const URL_RE = /(https?:\/\/[^\s]+)/gi;

export type MessagePart =
  | { type: 'text'; text: string }
  | { type: 'image'; n: string; caption: string };

export const imageToken = (n: number | string) => `[imagem ${n}]`;

/** Texto para exibir no histórico: troca o marcador `[imagem N]` por "📷 imagem". */
export const humanizeImageMarkers = (text: string) => text.replace(IMAGE_TOKEN_RE, '📷 imagem');

/** Números dos marcadores usados no texto, na ordem em que aparecem. */
export function usedImageNumbers(message: string): string[] {
  return Array.from(message.matchAll(IMAGE_TOKEN_RE), m => m[1]);
}

/** Quebra a mensagem nas partes que serão enviadas (texto e imagens). */
export function buildMessageParts(message: string, available: Set<string>): MessagePart[] {
  const tokens = Array.from(message.matchAll(IMAGE_TOKEN_RE));
  if (tokens.length === 0) {
    const text = message.trim();
    return text ? [{ type: 'text', text }] : [];
  }

  const parts: MessagePart[] = [];
  // Texto que ainda não tem imagem: entra na legenda da próxima imagem.
  let pending = message.slice(0, tokens[0].index).trim();

  tokens.forEach((tok, i) => {
    const start = (tok.index ?? 0) + tok[0].length;
    const end = i + 1 < tokens.length ? tokens[i + 1].index : message.length;
    const following = message.slice(start, end).trim();
    const n = tok[1];
    if (!available.has(n)) {
      pending = join(pending, following);
      return;
    }
    const caption = join(pending, following);
    pending = '';
    if (caption.length <= CAPTION_MAX) {
      parts.push({ type: 'image', n, caption });
    } else {
      parts.push({ type: 'image', n, caption: '' });
      parts.push({ type: 'text', text: caption });
    }
  });

  if (pending) {
    const last = parts[parts.length - 1];
    if (last?.type === 'image' && join(last.caption, pending).length <= CAPTION_MAX) {
      last.caption = join(last.caption, pending);
    } else {
      parts.push({ type: 'text', text: pending });
    }
  }

  const merged: MessagePart[] = [];
  parts.forEach(p => {
    const last = merged[merged.length - 1];
    if (p.type === 'text' && last?.type === 'text') last.text += `\n\n${p.text}`;
    else merged.push({ ...p });
  });
  return merged;
}

/** Separa o texto em trechos comuns e links, para a pré-visualização. */
export function splitLinks(text: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let last = 0;
  Array.from(text.matchAll(URL_RE)).forEach(m => {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ text: text.slice(last, idx) });
    out.push({ text: m[0], href: m[0] });
    last = idx + m[0].length;
  });
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** Valida uma URL digitada no "Inserir link" (aceita sem https://). */
export function normalizeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value || /\s/.test(value)) return null;
  const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return url.hostname.includes('.') ? withScheme : null;
  } catch {
    return null;
  }
}

/** Insere `snippet` na posição do cursor, com espaço/quebra em volta se precisar. */
export function insertAt(text: string, start: number, end: number, snippet: string, block = false) {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const sep = block ? '\n' : ' ';
  const pre = before && !/\s$/.test(before) ? sep : '';
  const post = after && !/^\s/.test(after) ? sep : '';
  const value = `${before}${pre}${snippet}${post}${after}`;
  const caret = before.length + pre.length + snippet.length + post.length;
  return { value, caret };
}
