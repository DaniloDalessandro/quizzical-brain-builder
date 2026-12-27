'use client';

import { useState, useEffect, useCallback } from 'react';
import { API } from '@/lib/api';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter,
} from '@/components/ui/sheet';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Plus, Search, FileText, Pencil, Trash2, RefreshCw,
  LayoutTemplate, Lock, Eye, Mail, Tag, Clock, Maximize2,
} from 'lucide-react';
import { cn } from '@/lib/utils';


interface Template {
  id: string; name: string; slug: string; category: string; category_label: string;
  subject: string; description: string; html_content: string; text_content: string;
  variables: string[]; language: string; status: string; status_label: string;
  is_system: boolean; created_at: string; updated_at: string;
}

const STATUS_COLORS: Record<string, string> = {
  active:   'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  draft:    'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  archived: 'bg-muted text-muted-foreground',
};

const CAT_COLORS: Record<string, string> = {
  auth:         'bg-blue-100 text-blue-700 dark:bg-blue-900/30',
  system:       'bg-purple-100 text-purple-700 dark:bg-purple-900/30',
  educational:  'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30',
  marketing:    'bg-orange-100 text-orange-700 dark:bg-orange-900/30',
  financial:    'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30',
  notification: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30',
  security:     'bg-red-100 text-red-700 dark:bg-red-900/30',
};

const CATEGORIES = [
  { value: 'auth',         label: 'Autenticação' },
  { value: 'system',       label: 'Sistema' },
  { value: 'educational',  label: 'Educação' },
  { value: 'marketing',    label: 'Marketing' },
  { value: 'financial',    label: 'Financeiro' },
  { value: 'notification', label: 'Notificações' },
  { value: 'security',     label: 'Segurança' },
];

const EMPTY: Partial<Template> = {
  name: '', slug: '', category: 'system', subject: '',
  description: '', html_content: '', text_content: '',
  variables: [], language: 'pt-BR', status: 'active',
};

// ─── Email Preview Panel ──────────────────────────────────────────────────────

function EmailPreview({ template, loading, onFullscreen }: {
  template: Template | null;
  loading?: boolean;
  onFullscreen: (t: Template) => void;
}) {
  if (!template) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-muted-foreground">
        <div className="p-5 rounded-2xl bg-muted/40 border border-dashed">
          <Eye className="h-10 w-10 opacity-30" />
        </div>
        <p className="text-sm font-medium">Selecione um template</p>
        <p className="text-xs text-center max-w-[200px]">Clique em um template à esquerda para visualizar o e-mail renderizado</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Preview header — simula cliente de email */}
      <div className="shrink-0 bg-muted/30 border-b px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-red-400" />
            <div className="w-2.5 h-2.5 rounded-full bg-yellow-400" />
            <div className="w-2.5 h-2.5 rounded-full bg-green-400" />
          </div>
          <span className="text-xs font-medium text-muted-foreground flex-1 text-center">Pré-visualização</span>
          <Button
            variant="ghost" size="icon" className="h-6 w-6"
            onClick={() => onFullscreen(template)}
            title="Expandir"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex items-center gap-2 bg-background rounded-md px-3 py-1.5 border">
            <Mail className="h-3 w-3 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">De:</span>
            <span className="font-medium">NexusIA &lt;support@nexusimulator.com&gt;</span>
          </div>
          <div className="flex items-center gap-2 bg-background rounded-md px-3 py-1.5 border">
            <Tag className="h-3 w-3 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Assunto:</span>
            <span className="font-medium truncate">{template.subject}</span>
          </div>
        </div>

        {template.variables.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-muted-foreground">Vars:</span>
            {template.variables.map(v => (
              <code key={v} className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded font-mono">
                {`{{${v}}}`}
              </code>
            ))}
          </div>
        )}
      </div>

      {/* Iframe do email */}
      <div className="flex-1 min-h-0 bg-[#f1f5f9] relative">
        {loading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#f1f5f9]">
            <div className="h-5 w-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            <span className="text-xs text-muted-foreground">Carregando preview...</span>
          </div>
        ) : template.html_content ? (
          <iframe
            key={template.id}
            srcDoc={template.html_content}
            title={`Preview: ${template.name}`}
            className="w-full h-full border-0"
            sandbox="allow-same-origin"
          />
        ) : (
          <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
            Sem HTML para exibir
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Panel ───────────────────────────────────────────────────────────────

export function TemplatesPanel() {
  const [templates, setTemplates]   = useState<Template[]>([]);
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState('');
  const [catFilter, setCatFilter]   = useState('all');
  const [selected, setSelected]     = useState<Template | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [sheetOpen, setSheetOpen]   = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [editing, setEditing]       = useState<Partial<Template>>(EMPTY);
  const [saving, setSaving]         = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('q', search);
      if (catFilter && catFilter !== 'all') params.set('category', catFilter);
      const r = await fetch(`${API}/emails/templates/?${params}`, { credentials: 'include' });
      if (!r.ok) throw new Error();
      const data = await r.json();
      setTemplates(data);
      if (selected) {
        const updated = data.find((t: Template) => t.id === selected.id);
        if (updated) setSelected(updated);
      }
    } catch {
      toast.error('Erro ao carregar templates');
    } finally {
      setLoading(false);
    }
  }, [search, catFilter, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const selectTemplate = async (t: Template) => {
    setSelected({ ...t });
    setLoadingDetail(true);
    try {
      const r = await fetch(`${API}/emails/templates/${t.id}/`, { credentials: 'include' });
      if (r.ok) setSelected(await r.json());
    } catch { /* mantém versão leve */ } finally {
      setLoadingDetail(false);
    }
  };

  const openNew  = () => { setEditing(EMPTY); setSheetOpen(true); };
  const openEdit = (t: Template, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditing({ ...t });
    setSheetOpen(true);
  };

  const save = async () => {
    if (!editing.name || !editing.subject || !editing.html_content) {
      toast.error('Preencha nome, assunto e HTML'); return;
    }
    setSaving(true);
    try {
      const isNew = !editing.id;
      const url   = isNew ? `${API}/emails/templates/` : `${API}/emails/templates/${editing.id}/`;
      const r     = await fetch(url, {
        method: isNew ? 'POST' : 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing),
      });
      if (!r.ok) throw new Error();
      toast(isNew ? 'Template criado!' : 'Template atualizado!');
      setSheetOpen(false);
      load();
    } catch {
      toast.error('Erro ao salvar template');
    } finally {
      setSaving(false);
    }
  };

  const del = async (t: Template, e: React.MouseEvent) => {
    e.stopPropagation();
    if (t.is_system) { toast.error('Templates de sistema não podem ser excluídos'); return; }
    if (!confirm(`Excluir "${t.name}"?`)) return;
    try {
      await fetch(`${API}/emails/templates/${t.id}/`, { method: 'DELETE', credentials: 'include' });
      toast('Template removido');
      if (selected?.id === t.id) setSelected(null);
      load();
    } catch {
      toast.error('Erro ao excluir');
    }
  };

  const field = (k: keyof Template, v: unknown) => setEditing(e => ({ ...e, [k]: v }));

  return (
    <div className="flex flex-col h-full gap-3 overflow-hidden">

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <div className="relative flex-1 min-w-[180px] max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar template..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9 h-9" />
        </div>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="w-36 h-9"><SelectValue placeholder="Categoria" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas</SelectItem>
            {CATEGORIES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="icon" className="h-9 w-9" onClick={load}><RefreshCw className="h-4 w-4" /></Button>
        <Button onClick={openNew} className="gap-2 h-9 ml-auto"><Plus className="h-4 w-4" />Novo template</Button>
      </div>

      {/* Split layout */}
      <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">

        {/* ── Left: Template list ── */}
        <div className="w-72 shrink-0 flex flex-col min-h-0 rounded-xl border bg-card overflow-hidden">
          <div className="px-3 py-2 border-b bg-muted/30 shrink-0">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
              {templates.length} template{templates.length !== 1 ? 's' : ''}
            </p>
          </div>
          <ScrollArea className="flex-1 min-h-0">
            {loading ? (
              <div className="p-3 space-y-2">
                {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
              </div>
            ) : templates.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 gap-2 text-muted-foreground">
                <LayoutTemplate className="h-8 w-8 opacity-20" />
                <p className="text-xs">Nenhum template</p>
                <Button variant="outline" size="sm" onClick={openNew} className="text-xs h-7">Criar</Button>
              </div>
            ) : (
              <div className="p-2 space-y-1">
                {templates.map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => selectTemplate(t)}
                    className={cn(
                      'w-full text-left p-3 rounded-lg border transition-all group',
                      selected?.id === t.id
                        ? 'bg-primary/10 border-primary/30 shadow-sm'
                        : 'bg-background hover:bg-muted/40 border-transparent hover:border-border',
                    )}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={cn('text-xs font-semibold truncate', selected?.id === t.id ? 'text-primary' : 'text-foreground')}>
                            {t.name}
                          </span>
                          {t.is_system && <Lock className="h-3 w-3 text-muted-foreground shrink-0" />}
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">{t.subject}</p>
                        <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                          <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-medium', CAT_COLORS[t.category] ?? 'bg-muted text-muted-foreground')}>
                            {t.category_label}
                          </span>
                          <span className={cn('text-[10px] px-1.5 py-0.5 rounded-full font-medium', STATUS_COLORS[t.status] ?? '')}>
                            {t.status_label}
                          </span>
                        </div>
                      </div>
                      {/* Actions — visíveis ao hover ou selecionado */}
                      <div className={cn(
                        'flex gap-0.5 shrink-0 transition-opacity',
                        selected?.id === t.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                      )}>
                        <button
                          type="button"
                          onClick={e => openEdit(t, e)}
                          className="p-1 rounded hover:bg-primary/10 text-muted-foreground hover:text-primary"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        {!t.is_system && (
                          <button
                            type="button"
                            onClick={e => del(t, e)}
                            className="p-1 rounded hover:bg-red-500/10 text-muted-foreground hover:text-red-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {t.variables.length > 0 && (
                      <div className="flex gap-1 mt-1.5 flex-wrap">
                        {t.variables.slice(0, 3).map(v => (
                          <code key={v} className="text-[9px] bg-muted px-1 rounded font-mono text-muted-foreground">
                            {`{{${v}}}`}
                          </code>
                        ))}
                        {t.variables.length > 3 && (
                          <span className="text-[9px] text-muted-foreground">+{t.variables.length - 3}</span>
                        )}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>

        {/* ── Right: Preview ── */}
        <div className="flex-1 min-h-0 rounded-xl border bg-card overflow-hidden">
          <EmailPreview template={selected} loading={loadingDetail} onFullscreen={t => { setSelected(t); setFullscreen(true); }} />
        </div>
      </div>

      {/* Edit Sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="p-0 flex flex-col sm:max-w-[600px] w-full">
          <SheetHeader className="p-6 pb-4 border-b shrink-0">
            <SheetTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-primary" />
              {editing.id ? 'Editar template' : 'Novo template'}
            </SheetTitle>
          </SheetHeader>
          <ScrollArea className="flex-1 min-h-0">
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 space-y-1">
                  <Label>Nome *</Label>
                  <Input value={editing.name ?? ''} onChange={e => field('name', e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Slug</Label>
                  <Input value={editing.slug ?? ''} onChange={e => field('slug', e.target.value)} placeholder="ex: boas_vindas" />
                </div>
                <div className="space-y-1">
                  <Label>Categoria</Label>
                  <Select value={editing.category ?? 'system'} onValueChange={v => field('category', v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-2 space-y-1">
                  <Label>Assunto *</Label>
                  <Input value={editing.subject ?? ''} onChange={e => field('subject', e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Status</Label>
                  <Select value={editing.status ?? 'active'} onValueChange={v => field('status', v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Ativo</SelectItem>
                      <SelectItem value="draft">Rascunho</SelectItem>
                      <SelectItem value="archived">Arquivado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Idioma</Label>
                  <Select value={editing.language ?? 'pt-BR'} onValueChange={v => field('language', v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pt-BR">Português (BR)</SelectItem>
                      <SelectItem value="en">English</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-2 space-y-1">
                  <Label>Descrição</Label>
                  <Input value={editing.description ?? ''} onChange={e => field('description', e.target.value)} />
                </div>
                <div className="col-span-2 space-y-1">
                  <Label>Variáveis (separadas por vírgula)</Label>
                  <Input
                    value={(editing.variables ?? []).join(', ')}
                    onChange={e => field('variables', e.target.value.split(',').map(v => v.trim()).filter(Boolean))}
                    placeholder="nome, email, link"
                  />
                </div>
                <div className="col-span-2 space-y-1">
                  <Label>HTML *</Label>
                  <Textarea
                    value={editing.html_content ?? ''}
                    onChange={e => field('html_content', e.target.value)}
                    rows={10}
                    className="font-mono text-xs"
                    placeholder="<!DOCTYPE html>..."
                  />
                </div>
                <div className="col-span-2 space-y-1">
                  <Label>Texto puro (fallback)</Label>
                  <Textarea
                    value={editing.text_content ?? ''}
                    onChange={e => field('text_content', e.target.value)}
                    rows={4}
                    className="text-xs"
                  />
                </div>
              </div>
            </div>
          </ScrollArea>
          <SheetFooter className="p-6 pt-4 border-t shrink-0 flex gap-2">
            <Button variant="outline" onClick={() => setSheetOpen(false)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Fullscreen preview sheet */}
      <Sheet open={fullscreen} onOpenChange={setFullscreen}>
        <SheetContent side="right" className="p-0 flex flex-col sm:max-w-[800px] w-full">
          <SheetHeader className="px-6 py-4 border-b shrink-0 flex-row items-center justify-between">
            <SheetTitle className="flex items-center gap-2 text-base">
              <Eye className="h-4 w-4 text-primary" />
              {selected?.name}
            </SheetTitle>
            <div className="flex gap-1.5 text-xs text-muted-foreground items-center">
              <Clock className="h-3 w-3" />
              <span>{selected?.updated_at ? new Date(selected.updated_at).toLocaleDateString('pt-BR') : ''}</span>
            </div>
          </SheetHeader>

          {/* Email client header */}
          <div className="shrink-0 bg-muted/20 border-b px-6 py-3 space-y-1.5">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground w-14 text-right text-xs">De:</span>
              <span className="font-medium text-xs">NexusIA &lt;support@nexusimulator.com&gt;</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground w-14 text-right text-xs">Assunto:</span>
              <span className="font-semibold text-sm">{selected?.subject}</span>
            </div>
            {selected && selected.variables.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground w-14 text-right text-xs">Vars:</span>
                <div className="flex gap-1 flex-wrap">
                  {selected.variables.map(v => (
                    <code key={v} className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded font-mono">
                      {`{{${v}}}`}
                    </code>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 bg-[#f1f5f9]">
            {selected?.html_content && (
              <iframe
                key={`full-${selected.id}`}
                srcDoc={selected.html_content}
                title={`Preview full: ${selected.name}`}
                className="w-full h-full border-0"
                sandbox="allow-same-origin"
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
