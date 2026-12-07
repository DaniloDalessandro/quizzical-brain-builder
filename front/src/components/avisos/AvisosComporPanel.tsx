'use client';

import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  Megaphone, Loader2, Send, Calendar, CheckCircle,
  Clock, Monitor, X, ChevronLeft, ChevronRight,
} from 'lucide-react';
import type { Notice } from './AvisosListaPanel';

const emptyForm = (): Partial<Notice> => ({
  title: '', message: '', notice_type: 'single',
  is_active: true, starts_at: null, ends_at: null,
});

/* ─── Live Modal Preview ───────────────────────────────────────────────────── */

function NoticeModalPreview({ form }: { form: Partial<Notice> }) {
  const hasContent = !!(form.title?.trim() || form.message?.trim());

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold flex items-center gap-2 text-muted-foreground">
        <Monitor className="h-4 w-4" />
        Pré-visualização
      </p>

      {/* Browser frame */}
      <div className="rounded-2xl border-[3px] border-border shadow-md overflow-hidden">
        {/* Browser chrome */}
        <div className="bg-muted/60 px-3 py-2 flex items-center gap-2 border-b">
          <div className="flex gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
            <span className="w-2.5 h-2.5 rounded-full bg-yellow-400" />
            <span className="w-2.5 h-2.5 rounded-full bg-green-400" />
          </div>
          <div className="flex-1 bg-background rounded-md px-2 py-0.5 text-[10px] text-muted-foreground text-center border">
            nexusimulator.com/dashboard
          </div>
        </div>

        {/* App content behind overlay */}
        <div className="relative bg-muted/20 min-h-[340px] flex items-center justify-center p-4">
          {/* Blurred background hint */}
          <div className="absolute inset-0 flex items-center justify-center opacity-10 select-none pointer-events-none">
            <div className="space-y-2 w-full px-6">
              {[80, 60, 70, 50].map((w, i) => (
                <div key={i} className="h-2 bg-foreground rounded-full" style={{ width: `${w}%` }} />
              ))}
            </div>
          </div>

          {/* Overlay backdrop */}
          <div className="absolute inset-0 bg-black/40" />

          {/* The notice modal */}
          {!hasContent ? (
            <div className="relative z-10 text-center">
              <Megaphone className="h-8 w-8 text-white/40 mx-auto mb-2" />
              <p className="text-white/50 text-xs">O aviso aparecerá aqui</p>
            </div>
          ) : (
            <div className="relative z-10 w-full max-w-[280px] rounded-xl border-2 border-primary/40 bg-card overflow-hidden shadow-2xl">
              {/* Top bar */}
              <div className="bg-primary/10 px-4 pt-3 pb-2.5">
                <div className="flex items-center gap-2 pr-5">
                  <Megaphone className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="text-sm font-semibold leading-snug line-clamp-1">
                    {form.title?.trim() || 'Título do aviso'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-1.5">
                  {form.notice_type === 'single'
                    ? <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4 gap-0.5"><CheckCircle className="h-2.5 w-2.5" />Único</Badge>
                    : <Badge variant="outline"   className="text-[9px] px-1.5 py-0 h-4 gap-0.5"><Calendar   className="h-2.5 w-2.5" />Período</Badge>
                  }
                </div>
              </div>

              {/* Body */}
              <div className="px-4 py-3 space-y-2">
                <p className="text-[11px] leading-relaxed whitespace-pre-wrap text-foreground line-clamp-5 [overflow-wrap:anywhere]">
                  {form.message?.trim() || 'Mensagem do aviso…'}
                </p>
                {form.notice_type === 'period' && form.starts_at && (
                  <p className="text-[9px] text-muted-foreground">
                    Válido de {new Date(form.starts_at).toLocaleDateString('pt-BR')}
                    {form.ends_at ? ` até ${new Date(form.ends_at).toLocaleDateString('pt-BR')}` : ''}
                  </p>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-2.5 border-t flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <button className="w-5 h-5 rounded flex items-center justify-center opacity-30">
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                  <span className="text-[9px] text-muted-foreground">1 / 1</span>
                  <button className="w-5 h-5 rounded flex items-center justify-center opacity-30">
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
                <button className="flex items-center gap-1 px-2 py-1 rounded-md bg-primary text-primary-foreground text-[10px] font-medium">
                  <X className="h-2.5 w-2.5" />Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Info card */}
      <div className="p-3 rounded-xl border bg-muted/30 space-y-2">
        {[
          { label: 'Tipo',       value: form.notice_type === 'single' ? 'Aviso único' : 'Por período' },
          { label: 'Status',     value: form.is_active ? 'Ativo' : 'Inativo' },
          { label: 'Caracteres', value: String((form.message ?? '').length) },
        ].map(({ label, value }) => (
          <div key={label} className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">{label}</span>
            <span className="font-medium">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── Main ─────────────────────────────────────────────────────────────────── */

export function AvisosComporPanel({ onCreated }: { onCreated?: () => void }) {
  const [form,   setForm]   = useState<Partial<Notice>>(emptyForm());
  const [saving, setSaving] = useState(false);

  const setField = useCallback(<K extends keyof Notice>(k: K, v: Notice[K]) => {
    setForm(f => ({ ...f, [k]: v }));
  }, []);

  const handleSave = async () => {
    if (!form.title?.trim())   { toast.error('Título obrigatório');   return; }
    if (!form.message?.trim()) { toast.error('Mensagem obrigatória'); return; }
    if (form.notice_type === 'period') {
      if (!form.starts_at) { toast.error('Data de início obrigatória'); return; }
      if (!form.ends_at)   { toast.error('Data de término obrigatória'); return; }
      if (new Date(form.ends_at) <= new Date(form.starts_at)) {
        toast.error('Término deve ser posterior ao início');
        return;
      }
    }
    setSaving(true);
    try {
      const payload = {
        title:       form.title!.trim(),
        message:     form.message!.trim(),
        notice_type: form.notice_type,
        is_active:   form.is_active,
        starts_at:   form.notice_type === 'period' ? form.starts_at : null,
        ends_at:     form.notice_type === 'period' ? form.ends_at   : null,
      };
      const res = await fetch(`${API}/simulados/notices/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail ?? JSON.stringify(err));
      }
      toast.success(form.is_active ? 'Aviso publicado com sucesso!' : 'Aviso salvo como inativo.');
      setForm(emptyForm());
      onCreated?.();
    } catch (err: unknown) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full flex flex-col lg:flex-row gap-6">

      {/* ── Left: Form ─────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 min-w-0 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] p-[2px]">
          <div className="space-y-5 pr-2">

            {/* Título */}
            <div className="space-y-1.5">
              <Label htmlFor="cp-title">
                Título <span className="text-destructive">*</span>
              </Label>
              <Input
                id="cp-title"
                placeholder="Ex: Manutenção programada neste fim de semana"
                maxLength={150}
                value={form.title ?? ''}
                onChange={e => setField('title', e.target.value)}
              />
              <p className="text-xs text-muted-foreground text-right">{(form.title ?? '').length}/150</p>
            </div>

            {/* Mensagem */}
            <div className="space-y-1.5">
              <Label htmlFor="cp-msg">
                Mensagem <span className="text-destructive">*</span>
              </Label>
              <Textarea
                id="cp-msg"
                placeholder="Descreva o aviso com detalhes. Use linguagem clara e objetiva…"
                className="min-h-[130px] resize-y"
                value={form.message ?? ''}
                onChange={e => setField('message', e.target.value)}
              />
              <p className="text-xs text-muted-foreground text-right">{(form.message ?? '').length} caracteres</p>
            </div>

            <Separator />

            {/* Tipo */}
            <div className="space-y-2">
              <Label>Tipo de exibição</Label>
              <div className="grid grid-cols-2 gap-3">
                {([
                  { value: 'single', label: 'Aviso Único',  desc: 'Exibido uma única vez por usuário.', icon: CheckCircle },
                  { value: 'period', label: 'Por Período',  desc: 'Ativo dentro de um intervalo de datas.', icon: Calendar },
                ] as const).map(({ value, label, desc, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setField('notice_type', value)}
                    className={cn(
                      'text-left p-3 rounded-xl border transition-colors',
                      form.notice_type === value
                        ? 'border-primary bg-primary/5'
                        : 'border-border hover:bg-muted/40',
                    )}
                  >
                    <Icon className={cn('h-4 w-4 mb-1', form.notice_type === value ? 'text-primary' : 'text-muted-foreground')} />
                    <p className="text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Datas (period) */}
            {form.notice_type === 'period' && (
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cp-starts" className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />Início <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="cp-starts"
                    type="datetime-local"
                    value={form.starts_at ?? ''}
                    onChange={e => setField('starts_at', e.target.value || null)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-ends" className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />Término <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="cp-ends"
                    type="datetime-local"
                    value={form.ends_at ?? ''}
                    onChange={e => setField('ends_at', e.target.value || null)}
                  />
                </div>
              </div>
            )}

            {/* Ativo */}
            <div className="flex items-center justify-between p-3.5 rounded-xl border">
              <div>
                <p className="text-sm font-medium">Publicar aviso</p>
                <p className="text-xs text-muted-foreground">Quando ativo, será exibido imediatamente aos usuários.</p>
              </div>
              <Switch
                checked={form.is_active ?? true}
                onCheckedChange={v => setField('is_active', v)}
              />
            </div>

            {/* Submit */}
            <div className="flex items-center justify-end pt-2 border-t gap-3">
              <Button variant="outline" onClick={() => setForm(emptyForm())} disabled={saving}>
                Limpar
              </Button>
              <Button onClick={handleSave} disabled={saving} className="gap-2 px-6">
                {saving
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <Send className="h-4 w-4" />
                }
                Publicar aviso
              </Button>
            </div>

          </div>
      </div>

      {/* ── Right: Preview ─────────────────────────────────────────── */}
      <div className="w-full lg:w-[300px] shrink-0 overflow-y-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        <NoticeModalPreview form={form} />
      </div>

    </div>
  );
}
