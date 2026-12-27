'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Eye, Loader2, Send, UserPlus, Users, X } from 'lucide-react';
import { API } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  RecipientsDialog, summarizeRecipients, type Recipient,
} from '@/components/whatsapp/RecipientsDialog';

/**
 * Monta o HTML do comunicado. A assinatura padrão é do backend
 * (emails/signature.py), que a aplica em todo envio; aqui ela entra só na
 * pré-visualização, para o admin ver o e-mail como ele vai chegar.
 */
function emailHtml(body: string, signature = ''): string {
  const escaped = body.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char]!));
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:24px;background:#fff;color:#111827;font-family:Arial,sans-serif;font-size:14px;line-height:1.6"><div style="white-space:pre-wrap;overflow-wrap:anywhere">${escaped}</div>${signature}</body></html>`;
}

export function EmailSendPanel() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [selected, setSelected] = useState<Recipient[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [signatureHtml, setSignatureHtml] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/emails/signature/`, { credentials: 'include' })
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (!cancelled && data?.html) setSignatureHtml(data.html); })
      .catch(() => { /* sem a prévia da assinatura o envio continua normal */ });
    return () => { cancelled = true; };
  }, []);

  const subject = title.trim();
  // Só a prévia leva a assinatura; no envio quem acrescenta é o backend.
  const previewHtml = emailHtml(body, signatureHtml);
  const sendHtml = emailHtml(body);

  const handleSend = async () => {
    if (sending) return;
    if (!selected.length) { toast.error('Selecione pelo menos um destinatário'); return; }
    if (!subject) { toast.error('Informe o título do e-mail'); return; }
    if (!body.trim()) { toast.error('Escreva o corpo do e-mail'); return; }

    setSending(true);
    try {
      const response = await fetch(`${API}/emails/send/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: selected.map(user => user.email),
          subject,
          html: sendHtml,
          text: body,
        }),
      });
      if (!response.ok) throw new Error();
      toast.success(`E-mail enviado para ${selected.length} destinatário${selected.length > 1 ? 's' : ''}!`);
      setSelected([]);
    } catch {
      toast.error('Erro ao enviar e-mail');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-full min-h-0 gap-4 overflow-y-auto lg:overflow-hidden">
      <div className="flex-1 min-w-0 min-h-[420px] flex flex-col rounded-xl border bg-card overflow-hidden">
        <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Send className="h-4 w-4 text-primary" />Comunicado
          </span>
          <Button type="button" variant="outline" className="gap-2" onClick={() => setPickerOpen(true)} disabled={sending}>
            <UserPlus className="h-4 w-4" />
            {selected.length ? 'Alterar destinatários' : 'Selecionar destinatários'}
          </Button>
        </div>

        <div className="px-4 py-3 border-b space-y-1.5 shrink-0">
          <Label htmlFor="email-title" className="text-xs text-muted-foreground">Título</Label>
          <Input
            id="email-title"
            placeholder="Título do e-mail"
            maxLength={255}
            value={title}
            onChange={event => setTitle(event.target.value)}
            disabled={sending}
            required
          />
        </div>

        {selected.length > 0 && (
          <div className="px-4 py-3 border-b flex items-center gap-3 flex-wrap">
            <Badge className="gap-1.5 px-3 py-1 text-xs tabular-nums" aria-live="polite">
              <Users className="h-3.5 w-3.5" />
              {selected.length} {selected.length === 1 ? 'usuário selecionado' : 'usuários selecionados'}
            </Badge>
            <span className="text-xs text-muted-foreground">{summarizeRecipients(selected)}</span>
            <button type="button" onClick={() => setSelected([])} disabled={sending} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive disabled:opacity-50">
              <X className="h-3 w-3" />Limpar
            </button>
          </div>
        )}

        <Label htmlFor="email-body" className="sr-only">Corpo do e-mail</Label>
        <Textarea
          id="email-body"
          className="flex-1 min-h-[280px] w-full resize-none rounded-none border-0 p-5 text-sm leading-relaxed focus-visible:ring-0 focus-visible:ring-offset-0"
          placeholder="Escreva seu e-mail aqui..."
          value={body}
          onChange={event => setBody(event.target.value)}
          disabled={sending}
        />

        <div className="p-4 border-t flex items-center justify-between gap-3 flex-wrap shrink-0">
          <p className="text-xs text-muted-foreground">{body.length} caracteres</p>
          <Button onClick={handleSend} disabled={sending || !selected.length || !subject || !body.trim()} className="gap-2">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {sending ? 'Enviando...' : 'Enviar e-mail'}
          </Button>
        </div>
      </div>

      <aside className="w-full lg:w-[320px] shrink-0 min-h-[300px] lg:min-h-0 flex flex-col rounded-xl border bg-card overflow-hidden" aria-label="Pré-visualização do e-mail">
        <div className="p-3 border-b bg-muted/30 space-y-3 shrink-0">
          <p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground"><Eye className="h-3.5 w-3.5" />Pré-visualização</p>
          <div className="text-xs space-y-1.5">
            <p className="truncate"><span className="text-muted-foreground">Para: </span>{selected.length ? selected.map(user => user.email).join(', ') : 'Nenhum selecionado'}</p>
            <p className="truncate"><span className="text-muted-foreground">Assunto: </span>{subject || 'Título do e-mail'}</p>
          </div>
        </div>
        {body.trim() ? (
          <iframe srcDoc={previewHtml} title="Preview do comunicado" className="w-full flex-1 min-h-[240px] border-0 bg-white" sandbox="" />
        ) : (
          <div className="flex-1 min-h-[240px] flex items-center justify-center p-6 text-center text-xs text-muted-foreground">O corpo do e-mail aparecerá aqui conforme você digita.</div>
        )}
      </aside>

      <RecipientsDialog channel="email" open={pickerOpen} onOpenChange={setPickerOpen} selected={selected} onConfirm={setSelected} />
    </div>
  );
}
