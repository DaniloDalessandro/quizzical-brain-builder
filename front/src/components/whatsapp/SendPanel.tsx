'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Loader2, Send, Users, X, MessageSquare, ImageIcon, Smartphone, UserPlus, Link2, AlertTriangle, Braces,
} from 'lucide-react';
import { RecipientsDialog, summarizeRecipients, type Recipient } from './RecipientsDialog';
import {
  buildMessageParts, imageToken, insertAt, normalizeUrl, splitLinks, usedImageNumbers, IMAGE_TOKEN_RE,
} from './messageParts';

type UserOption = Recipient;

interface Template {
  id: string;
  name: string;
  content: string;
  category: string;
}

interface AttachedImage {
  n: number;
  id: string | null;   // id no backend (null enquanto envia)
  name: string;
  url: string;         // object URL para a pré-visualização
}

const ACCEPTED_IMAGES = 'image/jpeg,image/png,image/webp,image/gif';
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const VARIABLES = [
  { token: '{{primeiro_nome}}', label: 'Primeiro nome' },
  { token: '{{nome}}',          label: 'Nome completo' },
  { token: '{{email}}',         label: 'E-mail' },
];

/** Texto da pré-visualização: quebra palavras longas e deixa links clicáveis. */
function PreviewText({ text }: { text: string }) {
  return (
    <p className="text-[12px] text-gray-800 whitespace-pre-wrap leading-snug [overflow-wrap:anywhere]">
      {splitLinks(text).map((seg, i) =>
        seg.href ? (
          <a key={i} href={seg.href} target="_blank" rel="noopener noreferrer" className="text-blue-600 underline break-all">
            {seg.text}
          </a>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </p>
  );
}

function Bubble({ children }: { children: React.ReactNode }) {
  return (
    <div className="ml-auto w-fit max-w-[88%] min-w-0 bg-[#dcf8c6] rounded-lg rounded-tr-none px-2.5 py-2 shadow-sm space-y-1.5 overflow-hidden">
      {children}
      <div className="flex items-center justify-end gap-1">
        <span className="text-[10px] text-gray-500">agora</span>
        <span className="text-[10px] text-blue-500">✓✓</span>
      </div>
    </div>
  );
}

export function SendPanel() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selected,  setSelected]  = useState<UserOption[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [tplId,     setTplId]     = useState<string>('none');
  const [message,   setMessage]   = useState('');
  const [images,    setImages]    = useState<AttachedImage[]>([]);
  const [linkOpen,  setLinkOpen]  = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [sending,   setSending]   = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Última posição do cursor: o popover de link tira o foco do campo.
  // -1 = ainda não clicou no campo: insere no fim do texto.
  const selectionRef = useRef<{ start: number; end: number }>({ start: -1, end: -1 });

  const rememberSelection = () => {
    const el = textareaRef.current;
    if (el) selectionRef.current = { start: el.selectionStart, end: el.selectionEnd };
  };

  const insertSnippet = (snippet: string, block = false) => {
    const el = textareaRef.current;
    const { start, end } = el && document.activeElement === el
      ? { start: el.selectionStart, end: el.selectionEnd }
      : selectionRef.current.start < 0 || selectionRef.current.end > message.length
        ? { start: message.length, end: message.length }
        : selectionRef.current;
    const { value, caret } = insertAt(message, start, end, snippet, block);
    setMessage(value);
    selectionRef.current = { start: caret, end: caret };
    requestAnimationFrame(() => {
      const t = textareaRef.current;
      if (!t) return;
      t.focus();
      t.setSelectionRange(caret, caret);
    });
  };

  const fetchTemplates = useCallback(async () => {
    try {
      const res  = await fetch(`${API}/whatsapp/templates/?is_active=true`, { credentials: 'include' });
      const json = await res.json();
      setTemplates(Array.isArray(json) ? json : (json.results ?? []));
    } catch { /* silent */ }
  }, []);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  // Libera os object URLs das imagens ao sair da tela.
  const imagesRef = useRef(images);
  imagesRef.current = images;
  useEffect(() => () => { imagesRef.current.forEach(img => URL.revokeObjectURL(img.url)); }, []);

  const pickTemplate = (id: string) => {
    setTplId(id);
    if (id !== 'none') {
      const tpl = templates.find(t => t.id === id);
      if (tpl) setMessage(tpl.content);
    }
  };

  const handleInsertLink = () => {
    const url = normalizeUrl(linkValue);
    if (!url) { toast.error('Link inválido. Ex.: https://nexusimulator.com'); return; }
    insertSnippet(url);
    setLinkValue('');
    setLinkOpen(false);
  };

  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ACCEPTED_IMAGES.split(',').includes(file.type)) { toast.error('Use JPG, PNG, WEBP ou GIF.'); return; }
    if (file.size > MAX_IMAGE_BYTES) { toast.error('Imagem maior que 5 MB.'); return; }

    const n = images.reduce((max, img) => Math.max(max, img.n), 0) + 1;
    const url = URL.createObjectURL(file);
    setImages(prev => [...prev, { n, id: null, name: file.name, url }]);
    insertSnippet(imageToken(n), true);

    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API}/whatsapp/media/`, { method: 'POST', credentials: 'include', body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? 'Não foi possível enviar a imagem.');
      setImages(prev => prev.map(img => (img.n === n ? { ...img, id: json.id } : img)));
    } catch (err) {
      toast.error((err as Error).message);
      removeImage(n);
    }
  };

  const removeImage = (n: number) => {
    setImages(prev => {
      const img = prev.find(i => i.n === n);
      if (img) URL.revokeObjectURL(img.url);
      return prev.filter(i => i.n !== n);
    });
    // Tira o marcador do texto junto com a linha em branco que sobra.
    const re = new RegExp(`\\n?\\[imagem\\s+${n}\\]\\n?`, 'gi');
    setMessage(prev => prev.replace(re, '\n').replace(/^\n+/, ''));
  };

  // ── Estado derivado ───────────────────────────────────────────────────────
  const uploading = images.some(img => !img.id);
  const readyNumbers = useMemo(
    () => new Set(images.filter(img => img.id).map(img => String(img.n))),
    [images],
  );
  const allNumbers = useMemo(() => new Set(images.map(img => String(img.n))), [images]);
  const used = usedImageNumbers(message);
  const orphanTokens = Array.from(new Set(used.filter(n => !allNumbers.has(n))));
  const unusedImages = images.filter(img => !used.includes(String(img.n)));
  // Prévia com as variáveis preenchidas para o primeiro destinatário (ou um exemplo).
  const previewMessage = useMemo(() => {
    const first = selected[0];
    const nome = first?.name || 'Maria Silva';
    const now = new Date();
    const vars: Record<string, string> = {
      nome,
      primeiro_nome: nome.split(' ')[0],
      email: first?.email || 'maria@exemplo.com',
      whatsapp: first?.whatsapp || '',
      data: now.toLocaleDateString('pt-BR'),
      horario: now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    };
    return message.replace(/\{\{(\w+)\}\}/g, (all, key: string) => vars[key] ?? all);
  }, [message, selected]);
  const parts = useMemo(() => buildMessageParts(previewMessage, allNumbers), [previewMessage, allNumbers]);
  const imageByN = (n: string) => images.find(img => String(img.n) === n);
  const textLength = message.replace(IMAGE_TOKEN_RE, '').trim().length;

  const handleSend = async () => {
    if (!message.trim()) { toast.error('Mensagem obrigatória'); return; }
    if (selected.length === 0) { toast.error('Selecione ao menos um destinatário'); return; }
    if (uploading) { toast.error('Aguarde as imagens terminarem de enviar.'); return; }
    if (orphanTokens.length) {
      toast.error(`Marcador sem imagem: ${orphanTokens.map(n => imageToken(n)).join(', ')}`);
      return;
    }

    setSending(true);
    try {
      const imageMap: Record<string, string> = {};
      images.forEach(img => {
        if (img.id && used.includes(String(img.n))) imageMap[String(img.n)] = img.id;
      });

      const res = await fetch(`${API}/whatsapp/send/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: message.trim(),
          template_id: tplId !== 'none' ? tplId : undefined,
          user_ids: selected.map(u => u.id),
          images: imageMap,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const detail = json.error ?? json.non_field_errors?.join(' ') ?? JSON.stringify(json);
        throw new Error(detail);
      }
      toast(`${json.queued ?? 0} mensagem(ns) enfileirada(s)`);
      setSelected([]);
      setMessage('');
      setTplId('none');
      images.forEach(img => URL.revokeObjectURL(img.url));
      setImages([]);
    } catch (err: unknown) {
      toast.error((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-full flex flex-col lg:flex-row gap-6">

      {/* ── Left: Form ───────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 min-w-0 space-y-4 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] p-[6px]">

        {/* Recipients */}
        <div className="space-y-3">
          <Label className="text-sm font-semibold">Destinatários</Label>
          <div className="flex items-center gap-3 flex-wrap">
            <Button type="button" variant="outline" className="gap-2" onClick={() => setPickerOpen(true)}>
              <UserPlus className="h-4 w-4" />
              {selected.length === 0 ? 'Selecionar destinatários' : 'Alterar destinatários'}
            </Button>
            {selected.length > 0 && (
              <>
                <Badge className="gap-1.5 px-3 py-1 text-xs tabular-nums" aria-live="polite" data-testid="recipients-count">
                  <Users className="h-3.5 w-3.5" />
                  {selected.length} {selected.length === 1 ? 'usuário selecionado' : 'usuários selecionados'}
                </Badge>
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
                >
                  <X className="h-3 w-3" />Limpar
                </button>
              </>
            )}
          </div>
          {selected.length > 0 && (
            <p className="text-xs text-muted-foreground px-1">{summarizeRecipients(selected)}</p>
          )}
          <RecipientsDialog
            open={pickerOpen}
            onOpenChange={setPickerOpen}
            selected={selected}
            onConfirm={setSelected}
          />
        </div>

        <Separator />

        {/* Template */}
        <div className="space-y-1.5 max-w-sm">
          <Label className="text-xs text-muted-foreground">Template <span className="font-normal">(opcional)</span></Label>
          <Select value={tplId} onValueChange={pickTemplate}>
            <SelectTrigger className="h-9 text-sm">
              <SelectValue placeholder="Personalizada" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Mensagem personalizada</SelectItem>
              {templates.map(t => (
                <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Message */}
        <div className="space-y-1.5">
          <Label htmlFor="send-msg" className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4" />
            Mensagem <span className="text-destructive">*</span>
          </Label>

          <div className="rounded-md border focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
            {/* Toolbar */}
            <div className="flex items-center gap-1 flex-wrap border-b px-1.5 py-1 bg-muted/30" role="toolbar" aria-label="Inserir na mensagem">
              <Popover open={linkOpen} onOpenChange={setLinkOpen}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onMouseDown={rememberSelection}>
                    <Link2 className="h-3.5 w-3.5" />Link
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-3 space-y-2" align="start">
                  <Label htmlFor="insert-link" className="text-xs">Inserir link onde está o cursor</Label>
                  <div className="flex gap-2">
                    <Input
                      id="insert-link"
                      autoFocus
                      className="h-8 text-sm"
                      placeholder="https://nexusimulator.com"
                      value={linkValue}
                      onChange={e => setLinkValue(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleInsertLink(); } }}
                    />
                    <Button type="button" size="sm" className="h-8" onClick={handleInsertLink}>Inserir</Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">Também dá para colar a URL direto no texto.</p>
                </PopoverContent>
              </Popover>

              <Button
                type="button" variant="ghost" size="sm" className="h-7 gap-1.5 text-xs"
                onMouseDown={rememberSelection}
                onClick={() => fileRef.current?.click()}
              >
                <ImageIcon className="h-3.5 w-3.5" />Imagem
              </Button>
              <input
                ref={fileRef} type="file" className="hidden" accept={ACCEPTED_IMAGES}
                onChange={handleImageChange} aria-label="Anexar imagem"
              />

              <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
              <Braces className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              {VARIABLES.map(v => (
                <button
                  key={v.token}
                  type="button"
                  onMouseDown={rememberSelection}
                  onClick={() => insertSnippet(v.token)}
                  title={`Inserir ${v.token}`}
                  className="h-6 px-2 rounded-md text-[11px] text-muted-foreground hover:bg-background hover:text-foreground transition-colors"
                >
                  {v.label}
                </button>
              ))}
            </div>

            <Textarea
              id="send-msg"
              ref={textareaRef}
              placeholder="Escreva a mensagem. Use Link e Imagem para colocar em qualquer ponto do texto."
              className="min-h-[140px] resize-y border-0 rounded-t-none focus-visible:ring-0 focus-visible:ring-offset-0 text-sm [&::-webkit-scrollbar]:hidden [scrollbar-width:none] [-ms-overflow-style:none]"
              value={message}
              onChange={e => setMessage(e.target.value)}
              onSelect={rememberSelection}
              onBlur={rememberSelection}
            />
          </div>

          <div className="flex items-start justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              A imagem vai na mesma mensagem que o texto: no WhatsApp a foto fica em cima e o texto embaixo, como legenda.
              Com mais de uma imagem, vai uma mensagem por imagem.
            </p>
            <p className="text-xs text-muted-foreground shrink-0 tabular-nums">{textLength} caracteres</p>
          </div>

          {/* Attached images */}
          {images.length > 0 && (
            <ul className="flex flex-wrap gap-2 pt-1" aria-label="Imagens anexadas">
              {images.map(img => (
                <li key={img.n} className="flex items-center gap-2 rounded-lg border bg-muted/30 p-1.5 pr-2">
                  <span className="relative h-10 w-10 shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt={img.name} className="h-10 w-10 rounded-md object-cover border" />
                    {!img.id && (
                      <span className="absolute inset-0 flex items-center justify-center rounded-md bg-background/70">
                        <Loader2 className="h-4 w-4 animate-spin" />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium">{imageToken(img.n)}</span>
                    <span className="block text-[11px] text-muted-foreground truncate max-w-[140px]">{img.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeImage(img.n)}
                    className="p-1 rounded-md hover:bg-destructive/10 hover:text-destructive transition-colors"
                    aria-label={`Remover ${imageToken(img.n)}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {(orphanTokens.length > 0 || unusedImages.length > 0) && (
            <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                {orphanTokens.length > 0 && (
                  <p>Sem imagem anexada: {orphanTokens.map(n => imageToken(n)).join(', ')}. Remova o marcador ou anexe a imagem.</p>
                )}
                {unusedImages.length > 0 && (
                  <p>
                    {unusedImages.map(img => imageToken(img.n)).join(', ')} não está no texto e não será enviada.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t">
          <p className="text-sm text-muted-foreground">
            {selected.length === 0 ? 'Nenhum destinatário selecionado' : `${selected.length} destinatário(s)`}
          </p>
          <Button onClick={handleSend} disabled={sending || uploading} className="gap-2">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Enfileirar envio
          </Button>
        </div>
      </div>

      {/* ── Right: WhatsApp Preview ───────────────────────────────── */}
      <div className="w-full lg:w-[300px] shrink-0 min-w-0 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        <div className="space-y-3">
          <p className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
            <Smartphone className="h-4 w-4" />
            Pré-visualização
          </p>

          {/* Phone frame */}
          <div className="rounded-2xl border-[3px] border-border overflow-hidden shadow-md">
            {/* WA header */}
            <div className="bg-[#075e54] px-3 py-2 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                <Users className="h-4 w-4 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-white text-xs font-semibold leading-tight truncate">
                  {selected.length > 0 ? selected[0].name : 'Destinatário'}
                </p>
                <p className="text-white/60 text-[10px]">
                  {selected.length > 1 ? `+${selected.length - 1} outro(s)` : 'online'}
                </p>
              </div>
            </div>

            {/* Chat area */}
            <div className="bg-[#e5ddd5] p-3 min-h-[260px] max-h-[520px] overflow-y-auto flex flex-col justify-end gap-1.5" data-testid="wa-preview">
              {parts.length === 0 ? (
                <p className="text-center text-[11px] text-gray-400 py-10">A mensagem aparecerá aqui</p>
              ) : (
                parts.map((part, i) => {
                  if (part.type === 'text') {
                    return <Bubble key={i}><PreviewText text={part.text} /></Bubble>;
                  }
                  const img = imageByN(part.n);
                  return (
                    <Bubble key={i}>
                      {img && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={img.url} alt={img.name} className={cn('rounded-md w-full object-cover max-h-48', !img.id && 'opacity-60')} />
                      )}
                      {part.caption && <PreviewText text={part.caption} />}
                    </Bubble>
                  );
                })
              )}
            </div>

            {/* Input bar */}
            <div className="bg-[#f0f0f0] px-2 py-1.5 flex items-center gap-1.5">
              <div className="flex-1 bg-white rounded-full px-3 py-1">
                <p className="text-[11px] text-gray-400">Mensagem</p>
              </div>
              <div className="w-7 h-7 rounded-full bg-[#075e54] flex items-center justify-center shrink-0">
                <Send className="h-3 w-3 text-white ml-0.5" />
              </div>
            </div>
          </div>

          {/* Stats card */}
          <div className="p-3 rounded-xl border bg-muted/30 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Destinatários</span>
              <span className="font-medium">{`${selected.length} selecionado(s)`}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Caracteres</span>
              <span className="font-medium tabular-nums">{textLength}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Imagens</span>
              <span className="font-medium tabular-nums">{used.filter(n => allNumbers.has(n)).length}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">Mensagens por pessoa</span>
              <span className="font-medium tabular-nums">{parts.length}</span>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
