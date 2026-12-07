'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { DeleteConfirmDialog } from '@/components/admin/DeleteConfirmDialog';
import {
  Plus, MoreHorizontal, Pencil, Trash2, Copy, Star, FileText, Loader2, CheckCircle, XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface Template {
  id: string;
  name: string;
  category: string;
  content: string;
  is_favorite: boolean;
  is_active: boolean;
  created_by_name?: string;
  created_at: string;
}

const CATEGORIES = [
  { value: 'geral',       label: 'Geral' },
  { value: 'boas_vindas', label: 'Boas-vindas' },
  { value: 'simulado',    label: 'Simulado' },
  { value: 'pagamento',   label: 'Pagamento' },
  { value: 'lembrete',    label: 'Lembrete' },
  { value: 'resultado',   label: 'Resultado' },
];

// Só as variáveis que o envio manual preenche (build_context_for_user no backend).
const VARIABLES_HELP = ['{{nome}}', '{{primeiro_nome}}', '{{email}}', '{{data}}', '{{horario}}'];

const emptyForm = (): Partial<Template> => ({
  name: '', category: 'geral', content: '', is_favorite: false, is_active: true,
});

export function TemplatesPanel() {
  const [data,    setData]    = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [search,  setSearch]  = useState('');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing,   setEditing]   = useState<Template | null>(null);
  const [form,      setForm]      = useState<Partial<Template>>(emptyForm());
  const [saving,    setSaving]    = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Template | null>(null);
  const [deleting,     setDeleting]     = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${API}/whatsapp/templates/`, { credentials: 'include' });
      const json = await res.json();
      setData(Array.isArray(json) ? json : (json.results ?? []));
    } catch {
      toast.error('Erro ao carregar templates');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = useMemo(() =>
    data.filter(t => t.name.toLowerCase().includes(search.toLowerCase()) || t.content.toLowerCase().includes(search.toLowerCase())),
  [data, search]);

  const openAdd = () => { setEditing(null); setForm(emptyForm()); setSheetOpen(true); };

  const openEdit = (t: Template) => {
    setEditing(t);
    setForm({ name: t.name, category: t.category, content: t.content, is_favorite: t.is_favorite, is_active: t.is_active });
    setSheetOpen(true);
  };

  const openDuplicate = (t: Template) => {
    setEditing(null);
    setForm({ name: `Cópia de ${t.name}`, category: t.category, content: t.content, is_favorite: false, is_active: false });
    setSheetOpen(true);
  };

  const toggleFavorite = async (t: Template) => {
    try {
      const res = await fetch(`${API}/whatsapp/templates/${t.id}/toggle-favorite/`, {
        method: 'POST', credentials: 'include',
      });
      if (!res.ok) throw new Error();
      setData(d => d.map(x => x.id === t.id ? { ...x, is_favorite: !x.is_favorite } : x));
    } catch {
      toast.error('Erro ao atualizar favorito');
    }
  };

  const handleSave = async () => {
    if (!form.name?.trim())    { toast.error('Nome obrigatório'); return; }
    if (!form.content?.trim()) { toast.error('Conteúdo obrigatório'); return; }
    setSaving(true);
    try {
      const url    = editing ? `${API}/whatsapp/templates/${editing.id}/` : `${API}/whatsapp/templates/`;
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error('Erro ao salvar');
      toast(editing ? 'Template atualizado' : 'Template criado');
      setSheetOpen(false);
      fetchData();
    } catch (err: unknown) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await fetch(`${API}/whatsapp/templates/${deleteTarget.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      toast('Template excluído');
      fetchData();
    } catch {
      toast.error('Erro ao excluir');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10 border border-primary/20">
            <FileText className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="font-semibold text-base">Templates de Mensagem</h2>
            <p className="text-xs text-muted-foreground">{data.length} template{data.length !== 1 ? 's' : ''}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Input
            placeholder="Buscar template..."
            className="h-9 w-64 text-sm"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <Button onClick={openAdd} className="gap-2 shadow-sm">
            <Plus className="h-4 w-4" />Novo Template
          </Button>
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground text-sm">
          <FileText className="h-8 w-8 mx-auto mb-3 opacity-30" />
          {search ? 'Nenhum template encontrado' : 'Nenhum template criado ainda'}
        </div>
      ) : (
        <div className="grid gap-3">
          {filtered.map(t => (
            <div key={t.id} className="p-4 rounded-xl border bg-card hover:bg-muted/30 transition-colors">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm">{t.name}</span>
                    {t.is_favorite && <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" />}
                    <Badge variant="outline" className="text-xs capitalize">{CATEGORIES.find(c => c.value === t.category)?.label ?? t.category}</Badge>
                    {t.is_active
                      ? <Badge className="bg-green-500/10 text-green-600 border-0 text-xs gap-1"><CheckCircle className="h-3 w-3" />Ativo</Badge>
                      : <Badge variant="secondary" className="text-xs gap-1"><XCircle className="h-3 w-3" />Inativo</Badge>
                    }
                  </div>
                  <p className="text-xs text-muted-foreground mt-1.5 line-clamp-2 whitespace-pre-wrap">{t.content}</p>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onClick={() => openEdit(t)}>
                      <Pencil className="h-4 w-4 mr-2" />Editar
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openDuplicate(t)}>
                      <Copy className="h-4 w-4 mr-2" />Duplicar
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => toggleFavorite(t)}>
                      <Star className={cn('h-4 w-4 mr-2', t.is_favorite && 'fill-yellow-400 text-yellow-400')} />
                      {t.is_favorite ? 'Desfavoritar' : 'Favoritar'}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeleteTarget(t)}>
                      <Trash2 className="h-4 w-4 mr-2" />Excluir
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="p-0 flex flex-col sm:max-w-[45vw] w-full">
          <SheetHeader className="px-6 pt-6 pb-4 border-b shrink-0">
            <SheetTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              {editing ? 'Editar Template' : 'Novo Template'}
            </SheetTitle>
          </SheetHeader>
          <ScrollArea className="flex-1 min-h-0">
            <div className="px-6 py-5 space-y-5">

              <div className="space-y-1.5">
                <Label htmlFor="tpl-name">Nome <span className="text-destructive">*</span></Label>
                <Input id="tpl-name" placeholder="Ex: Boas-vindas padrão" value={form.name ?? ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tpl-category">Categoria</Label>
                <Select value={form.category ?? 'geral'} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                  <SelectTrigger id="tpl-category"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tpl-content">Conteúdo <span className="text-destructive">*</span></Label>
                <Textarea
                  id="tpl-content"
                  placeholder="Olá {{nome}}, bem-vindo à plataforma!"
                  className="min-h-[140px] resize-y font-mono text-sm"
                  value={form.content ?? ''}
                  onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {VARIABLES_HELP.map(v => (
                    <button
                      key={v}
                      type="button"
                      className="text-xs px-2 py-0.5 rounded bg-muted hover:bg-muted/80 text-muted-foreground font-mono transition-colors"
                      onClick={() => setForm(f => ({ ...f, content: (f.content ?? '') + v }))}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Clique nas variáveis acima para inserir no conteúdo.</p>
              </div>

              <Separator />

              <div className="flex items-center justify-between p-3 rounded-xl border">
                <div>
                  <p className="text-sm font-medium">Template ativo</p>
                  <p className="text-xs text-muted-foreground">Disponível para seleção no envio</p>
                </div>
                <Switch checked={form.is_active ?? true} onCheckedChange={v => setForm(f => ({ ...f, is_active: v }))} />
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl border">
                <div>
                  <p className="text-sm font-medium">Favorito</p>
                  <p className="text-xs text-muted-foreground">Aparece primeiro na lista</p>
                </div>
                <Switch checked={form.is_favorite ?? false} onCheckedChange={v => setForm(f => ({ ...f, is_favorite: v }))} />
              </div>

            </div>
          </ScrollArea>
          <SheetFooter className="px-6 py-4 border-t shrink-0 flex gap-2">
            <Button variant="outline" onClick={() => setSheetOpen(false)} disabled={saving}>Cancelar</Button>
            <Button onClick={handleSave} disabled={saving} className="flex-1">
              {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {editing ? 'Salvar' : 'Criar Template'}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={v => !v && setDeleteTarget(null)}
        title="Excluir Template"
        description={<>Deseja excluir <strong>&quot;{deleteTarget?.name}&quot;</strong>? Esta ação não pode ser desfeita.</>}
        onConfirm={handleDelete}
        loading={deleting}
      />
    </div>
  );
}
