'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { useAuth } from '@/hooks/useAuth';
import { useColumnVisibility } from '@/hooks/useColumnVisibility';
import Layout from '@/components/layout/Layout';
import { DataTable } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  HelpCircle, ImageIcon, Loader2, Plus, X, Upload,
  Pencil, Trash2, Eye, CheckCircle2, SlidersHorizontal, Building2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { DeleteConfirmDialog } from '@/components/admin/DeleteConfirmDialog';
import { StatusBadge } from '@/components/ui/status-badge';
import { TagMultiSelect } from '@/components/ui/tag-multi-select';
import { CreateQuestionWithAiDialog } from '@/components/quiz/CreateQuestionWithAiDialog';
import { ImportarQuestoesDialog } from '@/components/admin/ImportarQuestoesDialog';
import { QuestionDetails } from '@/components/admin/QuestionDetails';

/* ═══════════════════════════════════════════════════════════ */
/*  Types                                                       */
/* ═══════════════════════════════════════════════════════════ */

interface OptionItem  { id?: string; text: string; image?: string | null; is_correct: boolean; order_index: number; }
interface OptionForm  {
  id?:      string;
  text:     string;
  is_correct: boolean;
  image?:   string | null;   // figura já salva
  file?:    File | null;     // figura nova escolhida
  preview?: string | null;
  remover?: boolean;         // tirar a figura já salva
}

const opcaoTemFigura = (o: OptionForm) => !!o.file || (!!o.image && !o.remover);
interface TagItem     { id: string; name: string; color: string; }
interface NatureItem  { id: string; name: string; is_active: boolean; }
interface DisciplineItem { id: string; name: string; }
interface BancaItem   { id: string; name: string; sigla: string | null; }

interface Question {
  id:              string;
  text:            string;
  type:            'multiple_choice' | 'true_false';
  is_active:       boolean;
  order_index:     number;
  nature_id:       string | null;
  nature_name:     string | null;
  discipline_id:   string | null;
  discipline_name: string | null;
  banca_id:        string | null;
  banca_name:      string | null;
  banca_sigla:     string | null;
  concurso:        string;
  ano:             number | null;
  tags:            TagItem[];
  options:         OptionItem[];
  image:           string | null;
  created_at:      string;
  updated_at:      string;
  created_by_name: string | null;
  updated_by_name: string | null;
}

import { API } from '@/lib/api';

function buildOptions(type: 'multiple_choice' | 'true_false'): OptionForm[] {
  if (type === 'true_false') return [
    { text: 'Verdadeiro', is_correct: true  },
    { text: 'Falso',      is_correct: false },
  ];
  return [
    { text: '', is_correct: true  },
    { text: '', is_correct: false },
    { text: '', is_correct: false },
    { text: '', is_correct: false },
  ];
}

/* ═══════════════════════════════════════════════════════════ */
/*  Page component                                              */
/* ═══════════════════════════════════════════════════════════ */

export default function QuestionsAdminPage() {
  const { isAdmin } = useAuth();

  useEffect(() => { document.title = 'NexusIA | Questões'; }, []);

  /* ── Data ── */
  const [data,      setData]      = useState<Question[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const requestSeq = useRef(0);
  const pageSize = 15;

  /* ── Catalogs ── */
  const [natures,     setNatures]     = useState<NatureItem[]>([]);
  const [disciplines, setDisciplines] = useState<DisciplineItem[]>([]);
  const [bancas,      setBancas]      = useState<BancaItem[]>([]);
  const [tags,        setTags]        = useState<TagItem[]>([]);

  /* ── Filters ── */
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>({ is_active: 'true' });

  /* ── Sheet ── */
  const [sheetOpen, setSheetOpen] = useState(false);
  const [viewMode,  setViewMode]  = useState(false);
  const [editing,   setEditing]   = useState<Question | null>(null);
  const [saving,    setSaving]    = useState(false);

  /* ── Form state ── */
  const [fText,     setFText]     = useState('');
  const [fType,     setFType]     = useState<'multiple_choice' | 'true_false'>('multiple_choice');
  const [fIsActive, setFIsActive] = useState(true);
  const [fNatureId, setFNatureId] = useState('');
  const [fDiscId,   setFDiscId]   = useState('');
  const [fBancaId,  setFBancaId]  = useState('');
  const [fConcurso, setFConcurso] = useState('');
  const [fAno,      setFAno]      = useState('');
  const [fTagIds,   setFTagIds]   = useState<string[]>([]);
  const [fOptions,   setFOptions]   = useState<OptionForm[]>(buildOptions('multiple_choice'));
  const [fErrors,    setFErrors]    = useState<Record<string, string>>({});
  const [fImageFile, setFImageFile] = useState<File | null>(null);
  const [fRemoverImagem, setFRemoverImagem] = useState(false);
  const [fImagePreview, setFImagePreview] = useState<string | null>(null);

  /* ── Nova Banca ── */
  const [newBancaOpen,  setNewBancaOpen]  = useState(false);
  const [newBancaName,  setNewBancaName]  = useState('');
  const [newBancaSigla, setNewBancaSigla] = useState('');
  const [newBancaSaving, setNewBancaSaving] = useState(false);

  /* ── Delete ── */
  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);
  const [deleting,     setDeleting]     = useState(false);

  const { columnVisibility, setColumnVisibility } = useColumnVisibility(
    'admin-questions-v3',
    ['text', 'type', 'nature_name', 'discipline_name', 'banca_name', 'concurso', 'ano', 'has_image', 'tags', 'is_active', 'created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    // Ocultas por padrão: Formato, Possui Imagem e Status a pedido do Danilo (29/12/2026)
    ['type', 'has_image', 'is_active', 'created_at', 'updated_at', 'created_by_name', 'updated_by_name'],
    4,
    ['banca_name'],
  );

  /* ─── Fetch ──────────────────────────────────────────────── */

  /* Busca por texto só depois que a pessoa para de digitar */
  const [searchText, setSearchText] = useState('');
  const [concursoBusca, setConcursoBusca] = useState('');
  const [anoBusca, setAnoBusca] = useState('');
  useEffect(() => {
    const t = setTimeout(() => {
      setSearchText((columnFilters.text ?? '').trim());
      setConcursoBusca((columnFilters.concurso ?? '').trim());
      setAnoBusca((columnFilters.ano ?? '').replace(/\D/g, ''));
    }, 400);
    return () => clearTimeout(t);
  }, [columnFilters.text, columnFilters.concurso, columnFilters.ano]);

  /* Paginação e filtros no servidor: só a página atual vem da API */
  const queryString = useMemo(() => {
    const p = new URLSearchParams({ page: String(pageIndex + 1), page_size: String(pageSize) });
    const add = (key: string, value?: string) => { if (value && value !== 'all') p.set(key, value); };
    add('search',     searchText);
    add('type',       columnFilters.type);
    add('nature',     columnFilters.nature_name);
    add('discipline', columnFilters.discipline_name);
    add('banca',      columnFilters.banca_name);
    add('concurso',   concursoBusca);
    add('ano',        anoBusca);
    add('tag',        columnFilters.tags);
    add('is_active',  columnFilters.is_active);
    add('has_image',  columnFilters.has_image);
    return p.toString();
  }, [pageIndex, searchText, concursoBusca, anoBusca, columnFilters]);

  const fetchData = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`${API}/simulados/questions/?${queryString}`, { credentials: 'include' });
      let json: any = null;
      try { json = await res.json(); } catch { /* corpo vazio ou não-JSON */ }
      if (!res.ok) throw new Error(json?.detail || `O servidor respondeu ${res.status}.`);
      if (!json || !Array.isArray(json.results)) throw new Error('Resposta inesperada do servidor.');
      if (seq !== requestSeq.current) return;
      setData(json.results);
      setTotalCount(Number(json.count) || 0);
    } catch (err) {
      if (seq !== requestSeq.current) return;
      setData([]);
      setTotalCount(0);
      setLoadError(`Não foi possível carregar as perguntas. ${err instanceof Error ? err.message : ''}`.trim());
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [queryString]);

  const fetchCatalogs = useCallback(async () => {
    try {
      const [rN, rD, rB, rT] = await Promise.all([
        fetch(`${API}/simulados/catalog/natures/?all=1`,     { credentials: 'include' }),
        fetch(`${API}/simulados/catalog/disciplines/?all=1`, { credentials: 'include' }),
        fetch(`${API}/simulados/catalog/bancas/?all=1`,      { credentials: 'include' }),
        fetch(`${API}/simulados/catalog/tags/?all=1`,        { credentials: 'include' }),
      ]);
      const [jN, jD, jB, jT] = await Promise.all([rN.json(), rD.json(), rB.json(), rT.json()]);
      setNatures(Array.isArray(jN)     ? jN : []);
      setDisciplines(Array.isArray(jD) ? jD : []);
      setBancas(Array.isArray(jB)      ? jB : []);
      setTags(Array.isArray(jT)        ? jT : []);
    } catch { /* silent */ }
  }, []);

  useEffect(() => { fetchData();     }, [fetchData]);
  useEffect(() => { fetchCatalogs(); }, [fetchCatalogs]);

  /* A importação em lote pode ter criado disciplinas, bancas e tags */
  const aoImportar = useCallback(() => { fetchData(); fetchCatalogs(); }, [fetchData, fetchCatalogs]);

  /* ?create=1 URL param */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('create') === '1') {
      resetForm(); setEditing(null); setViewMode(false); setSheetOpen(true);
      window.history.replaceState({}, '', '/admin/perguntas');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ─── Filtered data ──────────────────────────────────────── */

  useEffect(() => { setPageIndex(0); }, [columnFilters]);

  /* ─── Form helpers ───────────────────────────────────────── */

  const resetForm = () => {
    setFText(''); setFType('multiple_choice'); setFIsActive(true);
    setFNatureId(''); setFDiscId(''); setFBancaId(''); setFTagIds([]);
    setFConcurso(''); setFAno('');
    setFOptions(buildOptions('multiple_choice')); setFErrors({});
    setFImageFile(null); setFImagePreview(null); setFRemoverImagem(false);
  };

  const openCreate = useCallback(() => {
    setEditing(null); setViewMode(false); resetForm(); setSheetOpen(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openEdit = useCallback((q: Question) => {
    setEditing(q); setViewMode(false);
    setFText(q.text);
    setFType(q.type);
    setFIsActive(q.is_active);
    setFNatureId(q.nature_id ?? '');
    setFDiscId(q.discipline_id ?? '');
    setFBancaId(q.banca_id ?? '');
    setFConcurso(q.concurso ?? '');
    setFAno(q.ano ? String(q.ano) : '');
    setFTagIds(q.tags.map(t => t.id));
    setFOptions(
      q.options.length > 0
        ? q.options.map(o => ({ id: o.id, text: o.text, is_correct: o.is_correct, image: o.image ?? null }))
        : buildOptions(q.type),
    );
    setFErrors({});
    setFImageFile(null);
    setFImagePreview(null);
    setFRemoverImagem(false);
    setSheetOpen(true);
  }, []);

  const openView = useCallback((q: Question) => {
    setEditing(q); setViewMode(true); setSheetOpen(true);
  }, []);

  const handleTypeChange = (val: 'multiple_choice' | 'true_false') => {
    setFType(val); setFOptions(buildOptions(val));
  };


  const setCorrect    = (idx: number) => setFOptions(p => p.map((o, i) => ({ ...o, is_correct: i === idx })));
  const updateOptText = (idx: number, text: string) => setFOptions(p => p.map((o, i) => i === idx ? { ...o, text } : o));
  const addOption     = () => { if (fOptions.length < 6) setFOptions(p => [...p, { text: '', is_correct: false }]); };
  const setOptFile    = (idx: number, file: File | null) => setFOptions(p => p.map((o, i) => i === idx
    ? { ...o, file, preview: file ? URL.createObjectURL(file) : null, remover: file ? o.remover : true }
    : o));
  const removeOption  = (idx: number) => {
    if (fOptions.length <= 2) return;
    const next = fOptions.filter((_, i) => i !== idx);
    if (!next.some(o => o.is_correct)) next[0].is_correct = true;
    setFOptions(next);
  };

  /* ─── Criar Banca inline ─────────────────────────────────── */

  const handleCreateBanca = async () => {
    if (!newBancaName.trim()) { toast.error('Nome é obrigatório.'); return; }
    if (!newBancaSigla.trim()) { toast.error('Sigla é obrigatória.'); return; }
    setNewBancaSaving(true);
    try {
      const res = await fetch(`${API}/simulados/catalog/bancas/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newBancaName.trim(), sigla: newBancaSigla.trim() }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.name?.[0] ?? err.sigla?.[0] ?? err.detail ?? 'Erro ao criar banca');
      }
      const created: BancaItem = await res.json();
      setBancas(prev => [...prev, created]);
      setFBancaId(created.id);
      setNewBancaOpen(false);
      setNewBancaName('');
      setNewBancaSigla('');
      toast('Banca criada e selecionada');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setNewBancaSaving(false);
    }
  };

  /* ─── Save ───────────────────────────────────────────────── */

  const handleSave = async () => {
    const errs: Record<string, string> = {};
    if (!fText.trim()) errs.text       = 'Enunciado é obrigatório.';
    if (!fNatureId)    errs.nature     = 'Selecione o tipo.';
    if (!fDiscId)      errs.discipline = 'Selecione a disciplina.';
    if (!fBancaId)     errs.banca      = 'Selecione a banca.';
    if (fAno) {
      const anoNum = Number(fAno);
      const limite = new Date().getFullYear() + 1;
      if (!Number.isInteger(anoNum) || anoNum < 1950 || anoNum > limite) errs.ano = `Informe um ano entre 1950 e ${limite}.`;
    }
    const filledOpts = fOptions.filter(o => o.text.trim() || opcaoTemFigura(o));
    if (filledOpts.length < 2)             errs.options = 'Preencha pelo menos 2 opções (texto ou imagem).';
    if (!fOptions.some(o => o.is_correct)) errs.options = 'Marque ao menos uma opção como correta.';
    setFErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        text:      fText.trim(),
        type:      fType,
        is_active: fIsActive,
        nature:    fNatureId,
        tags:      fTagIds,
        options:   filledOpts.map((o, i) => ({
          ...(o.id ? { id: o.id } : {}),
          text:           o.text.trim(),
          is_correct:     o.is_correct,
          order_index:    i,
          tem_imagem:     opcaoTemFigura(o),
          remover_imagem: !!o.remover && !o.file,
        })),
      };
      if (editing && fRemoverImagem && !fImageFile) body.remover_imagem = true;
      body.discipline = fDiscId;
      body.banca = fBancaId;
      body.concurso = fConcurso.trim();
      body.ano = fAno ? Number(fAno) : null;

      const url    = editing ? `${API}/simulados/questions/${editing.id}/` : `${API}/simulados/questions/`;
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.text?.[0] ?? err.nature?.[0] ?? err.banca?.[0] ?? err.concurso?.[0] ?? err.ano?.[0] ?? err.discipline?.[0] ?? err.options?.[0] ?? err.detail ?? 'Erro ao salvar');
      }
      const saved: Question = await res.json();

      const opcoesSalvas = [...(saved.options ?? [])].sort((a, b) => a.order_index - b.order_index);
      const figurasNovas = filledOpts
        .map((o, i) => ({ file: o.file, id: opcoesSalvas[i]?.id }))
        .filter((f): f is { file: File; id: string } => !!f.file && !!f.id);
      if (fImageFile || figurasNovas.length > 0) {
        const fd = new FormData();
        if (fImageFile) fd.append('image', fImageFile);
        figurasNovas.forEach(f => fd.append(`option_image_${f.id}`, f.file));
        const resImg = await fetch(`${API}/simulados/questions/${saved.id}/`, {
          method: 'PATCH', credentials: 'include',
          body: fd,
        });
        if (!resImg.ok) {
          // A pergunta foi salva, mas a imagem não: não mostra "sucesso".
          // Mantém o formulário aberto em modo edição para reenviar a imagem.
          const errImg = await resImg.json().catch(() => ({}));
          setEditing(saved);
          fetchData();
          throw new Error(
            `A pergunta foi salva, mas a imagem não foi enviada: ${errImg.detail ?? errImg.image?.[0] ?? `erro ${resImg.status}`}. Tente enviar a imagem de novo.`,
          );
        }
      }

      toast(editing ? 'Pergunta atualizada' : 'Pergunta criada');
      setSheetOpen(false);
      fetchData();
    } catch (err: any) {
      setFErrors(e => ({ ...e, _api: err.message }));
    } finally {
      setSaving(false);
    }
  };

  /* ─── Delete ─────────────────────────────────────────────── */

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API}/simulados/questions/${deleteTarget.id}/`, {
        method: 'DELETE', credentials: 'include',
      });
      if (!res.ok && res.status !== 204) throw new Error('Erro ao excluir');
      toast('Pergunta excluída', { description: 'Removida logicamente do sistema.' });
      fetchData();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  /* ─── Columns ────────────────────────────────────────────── */

  const columns = useMemo<ColumnDef<Question>[]>(() => [
    {
      accessorKey: 'text',
      header: 'Enunciado',
      meta: { label: 'Enunciado', filterable: true, filterType: 'text' },
      cell: ({ getValue, row }) => (
        <div className="flex items-start gap-1.5 max-w-xs">
          <span className="text-sm line-clamp-2 flex-1">{getValue() as string}</span>
          {row.original.image && (
            <span title="Contém imagem" className="shrink-0 mt-0.5">
              <ImageIcon className="h-3.5 w-3.5 text-blue-500" />
            </span>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'type',
      header: 'Formato',
      meta: {
        label: 'Formato', filterable: true, filterType: 'select',
        filterOptions: [
          { value: 'multiple_choice', label: 'Múltipla Escolha' },
          { value: 'true_false',      label: 'Verdadeiro / Falso' },
        ],
      },
      cell: ({ getValue }) => {
        const t = getValue() as string;
        return (
          <Badge variant="outline" className={t === 'multiple_choice'
            ? 'text-blue-600 border-blue-300 bg-blue-50 dark:bg-blue-950/20 whitespace-nowrap'
            : 'text-purple-600 border-purple-300 bg-purple-50 dark:bg-purple-950/20 whitespace-nowrap'
          }>
            {t === 'multiple_choice' ? 'Múltipla Escolha' : 'V / F'}
          </Badge>
        );
      },
    },
    {
      accessorKey: 'nature_name',
      header: 'Tipo',
      meta: {
        label: 'Tipo', filterable: true, filterType: 'select' as const,
        filterOptions: natures.map(n => ({ value: n.id, label: n.name })),
      },
      cell: ({ getValue }) => (
        <span className="text-sm whitespace-nowrap">{(getValue() as string) || '-'}</span>
      ),
    },
    {
      accessorKey: 'discipline_name',
      header: 'Disciplina',
      meta: {
        label: 'Disciplina', filterable: true, filterType: 'select' as const,
        filterOptions: disciplines.map(d => ({ value: d.id, label: d.name })),
      },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">{(getValue() as string) || '-'}</span>
      ),
    },
    {
      accessorKey: 'banca_name',
      header: 'Banca',
      meta: {
        label: 'Banca', filterable: true, filterType: 'select' as const,
        filterOptions: [
          { value: 'sem_banca', label: 'Sem banca' },
          ...bancas.map(b => ({ value: b.id, label: b.sigla || b.name })),
        ],
      },
      cell: ({ row }) => {
        const sigla = row.original.banca_sigla;
        const name  = row.original.banca_name;
        const label = sigla || name;
        return (
          <span className="text-sm font-mono text-muted-foreground whitespace-nowrap">{label || '-'}</span>
        );
      },
    },
    {
      accessorKey: 'concurso',
      header: 'Concurso',
      meta: { label: 'Concurso', filterable: true, filterType: 'text' },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">{(getValue() as string) || '-'}</span>
      ),
    },
    {
      accessorKey: 'ano',
      header: 'Ano',
      meta: { label: 'Ano', filterable: true, filterType: 'text' },
      cell: ({ getValue }) => (
        <span className="text-sm tabular-nums text-muted-foreground">{(getValue() as number | null) ?? '-'}</span>
      ),
    },
    {
      id: 'has_image',
      accessorFn: (row) => (row.image ? 'sim' : 'nao'),
      header: 'Possui Imagem',
      meta: {
        label: 'Possui Imagem', filterable: true, filterType: 'select' as const,
        filterOptions: [
          { value: 'sim', label: 'SIM' },
          { value: 'nao', label: 'NÃO' },
        ],
      },
      cell: ({ row }) =>
        row.original.image ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 whitespace-nowrap">
            <ImageIcon className="h-3 w-3" /> SIM
          </span>
        ) : (
          <span className="text-xs text-muted-foreground/60 whitespace-nowrap">NÃO</span>
        ),
    },
    {
      accessorKey: 'tags',
      header: 'Tags',
      meta: {
        label: 'Tags', filterable: true, filterType: 'select' as const,
        filterOptions: tags.map(t => ({ value: t.id, label: t.name })),
      },
      cell: ({ getValue }) => {
        const tagList = (getValue() as TagItem[]) ?? [];
        if (!tagList.length) return <span className="text-xs text-muted-foreground/50 italic">-</span>;
        return (
          <div className="flex flex-wrap gap-1 max-w-[160px]">
            {tagList.map(t => (
              <span
                key={t.id}
                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium text-white"
                style={{ backgroundColor: t.color }}
              >
                {t.name}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      accessorKey: 'is_active',
      header: 'Status',
      meta: {
        label: 'Status', filterable: true, filterType: 'select',
        filterOptions: [
          { value: 'true',  label: 'Ativo'   },
          { value: 'false', label: 'Inativo' },
        ],
      },
      cell: ({ getValue }) => <StatusBadge active={getValue() as boolean} />,
    },
    {
      accessorKey: 'created_at',
      header: 'Criado em',
      meta: { label: 'Criado em', audit: true },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {new Date(getValue() as string).toLocaleDateString('pt-BR')}
        </span>
      ),
    },
    {
      accessorKey: 'updated_at',
      header: 'Atualizado em',
      meta: { label: 'Atualizado em', audit: true },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {new Date(getValue() as string).toLocaleDateString('pt-BR')}
        </span>
      ),
    },
    {
      accessorKey: 'created_by_name',
      header: 'Criado por',
      meta: { label: 'Criado por', audit: true },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground">{(getValue() as string) || '-'}</span>
      ),
    },
    {
      accessorKey: 'updated_by_name',
      header: 'Atualizado por',
      meta: { label: 'Atualizado por', audit: true },
      cell: ({ getValue }) => (
        <span className="text-sm text-muted-foreground">{(getValue() as string) || '-'}</span>
      ),
    },
    {
      id: 'actions',
      header: 'Ações',
      cell: ({ row }) => (
        <div className="flex items-center gap-0.5" onClick={e => e.stopPropagation()}>
          <Button
            size="icon" variant="ghost"
            className="h-7 w-7 hover:bg-primary/10 hover:text-primary"
            onClick={() => openView(row.original)}
            title="Visualizar"
          >
            <Eye className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon" variant="ghost"
            className="h-7 w-7 hover:bg-primary/10 hover:text-primary"
            onClick={() => openEdit(row.original)}
            title="Editar"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          {isAdmin && (
            <Button
              size="icon" variant="ghost"
              className="h-7 w-7 hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setDeleteTarget(row.original)}
              title="Excluir"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    },
  ], [openView, openEdit, isAdmin, natures, disciplines, bancas, tags]);

  /* ════════════════════════════════════════════════════════════ */
  /*  Render                                                       */
  /* ════════════════════════════════════════════════════════════ */

  return (
    <AdminGuard>
    <Layout>
      <div className="container py-8 space-y-6">

        <div className="flex flex-wrap items-center justify-between gap-4">
          <AdminPageHeader
            icon={<HelpCircle className="h-8 w-8 text-primary" />}
            title="Gerenciamento de Perguntas"
            description="Crie e gerencie o banco de perguntas disponíveis nos simulados"
          />
          <div className="flex items-center gap-2 flex-wrap">
            <Button onClick={openCreate} className="gap-2 shadow-sm">
              <Plus className="h-4 w-4" />Nova Pergunta
            </Button>
            <ImportarQuestoesDialog onSuccess={aoImportar} />
            {isAdmin && <CreateQuestionWithAiDialog onSuccess={fetchData} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-2 shadow-sm">
                  <SlidersHorizontal className="h-4 w-4" />Colunas
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <div className="flex items-center justify-between px-2 py-1.5">
                  <DropdownMenuLabel className="text-xs text-muted-foreground p-0">Colunas visíveis</DropdownMenuLabel>
                </div>
                <DropdownMenuSeparator />
                {columns.filter(col => !!(col as any).meta?.label || !!(col as any).accessorKey).map(col => {
                  const id = (col as any).accessorKey ?? (col as any).id;
                  const meta = (col as any).meta;
                  const isAudit = !!meta?.audit;
                  return (
                    <DropdownMenuCheckboxItem key={id} checked={columnVisibility[id] !== false}
                      onCheckedChange={v => setColumnVisibility(prev => ({ ...prev, [id]: v }))}
                      onSelect={e => e.preventDefault()} className="text-sm">
                      <span className={isAudit ? 'text-muted-foreground' : ''}>{meta?.label ?? id}</span>
                      {isAudit && <span className="ml-auto text-[10px] text-muted-foreground/60 font-normal">auditoria</span>}
                    </DropdownMenuCheckboxItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* ── DataTable ── */}
        <DataTable<Question>
          title="Perguntas"
          subtitle={loading ? 'Carregando…' : `${totalCount} registro${totalCount !== 1 ? 's' : ''}`}
          hideColumnsToggle
          columns={columns}
          data={data}
          serverPaginated
          loading={loading}
          error={loadError}
          onRetry={fetchData}
          pageIndex={pageIndex}
          pageSize={pageSize}
          totalCount={totalCount}
          onPageChange={setPageIndex}
          initialFilters={[{ id: 'is_active', value: 'true' }]}
          onFilterChange={(colId, value) => {
            setColumnFilters(prev => ({ ...prev, [colId]: value }));
            setPageIndex(0);
          }}
          columnVisibility={columnVisibility}
          onColumnVisibilityChange={setColumnVisibility}
        />
      </div>

      {/* ══════════════════════════════════════════════════════════ */}
      {/* Sheet - Criar / Editar / Visualizar                        */}
      {/* ══════════════════════════════════════════════════════════ */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="p-0 flex flex-col sm:max-w-[60vw] w-full overflow-x-hidden">

          {/* Header */}
          <div className="px-6 py-5 border-b border-border/60 shrink-0">
            <SheetHeader>
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <HelpCircle className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <SheetTitle className="text-left">
                    {viewMode ? 'Detalhes da Pergunta' : editing ? 'Editar Pergunta' : 'Nova Pergunta'}
                  </SheetTitle>
                  <SheetDescription className="text-left">
                    {viewMode
                      ? [editing?.nature_name, editing?.banca_sigla || editing?.banca_name].filter(Boolean).join(' · ') || 'Visualização dos dados da pergunta'
                      : editing
                        ? 'Altere os dados e salve as modificações'
                        : 'Preencha os campos para criar uma nova pergunta no banco'}
                  </SheetDescription>
                </div>
              </div>
            </SheetHeader>
          </div>

          {/* Scrollable form */}
          <ScrollArea className="flex-1 min-h-0 [&_[data-radix-scroll-area-viewport]>div]:!block [&_[data-radix-scroll-area-viewport]>div]:!min-w-0">
            <div className="px-6 py-5 space-y-6 min-w-0">

              {viewMode && editing ? (
                <QuestionDetails question={editing} />
              ) : (<>

              {/* Enunciado */}
              <div className="space-y-1.5">
                <Label htmlFor="q-text">
                  Enunciado {!viewMode && <span className="text-destructive">*</span>}
                </Label>
                <Textarea
                  id="q-text"
                  placeholder="Digite o enunciado da pergunta..."
                  value={viewMode ? (editing?.text ?? '') : fText}
                  onChange={e => { setFText(e.target.value); setFErrors(er => ({ ...er, text: '' })); }}
                  disabled={viewMode}
                  rows={4}
                  className={`resize-none ${fErrors.text ? 'border-destructive' : ''}`}
                />
                {fErrors.text && <p className="text-xs text-destructive">{fErrors.text}</p>}
              </div>

              <Separator />

              {/* Formato */}
              <div className="space-y-1.5">
                <Label>Formato {!viewMode && <span className="text-destructive">*</span>}</Label>
                {viewMode ? (
                  <Badge variant="outline" className={editing?.type === 'multiple_choice'
                    ? 'text-blue-600 border-blue-300 bg-blue-50'
                    : 'text-purple-600 border-purple-300 bg-purple-50'
                  }>
                    {editing?.type === 'multiple_choice' ? 'Múltipla Escolha' : 'Verdadeiro / Falso'}
                  </Badge>
                ) : (
                  <Select value={fType} onValueChange={v => handleTypeChange(v as 'multiple_choice' | 'true_false')}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="multiple_choice">Múltipla Escolha</SelectItem>
                      <SelectItem value="true_false">Verdadeiro / Falso</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </div>

              {/* Tipo + Disciplina */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Tipo {!viewMode && <span className="text-destructive">*</span>}</Label>
                  {viewMode ? (
                    <p className="text-sm text-muted-foreground">{editing?.nature_name || '-'}</p>
                  ) : (
                    <>
                      <Select
                        value={fNatureId || '__none__'}
                        onValueChange={v => { setFNatureId(v === '__none__' ? '' : v); setFErrors(e => ({ ...e, nature: '' })); }}
                      >
                        <SelectTrigger className={fErrors.nature ? 'border-destructive' : ''}>
                          <SelectValue placeholder="Selecione..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Selecione...</SelectItem>
                          {natures.map(n => (
                            <SelectItem key={n.id} value={n.id}>{n.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {fErrors.nature && <p className="text-xs text-destructive">{fErrors.nature}</p>}
                    </>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label>Disciplina {!viewMode && <span className="text-destructive">*</span>}</Label>
                  {viewMode ? (
                    <p className="text-sm text-muted-foreground">{editing?.discipline_name || '-'}</p>
                  ) : (
                    <Select value={fDiscId || '__none__'} onValueChange={v => { setFDiscId(v === '__none__' ? '' : v); setFErrors(e => ({ ...e, discipline: '' })); }}>
                      <SelectTrigger className={fErrors.discipline ? 'border-destructive' : ''}><SelectValue placeholder="Selecione a disciplina..." /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Selecione a disciplina...</SelectItem>
                        {disciplines.map(d => (
                          <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {fErrors.discipline && <p className="text-xs text-destructive">{fErrors.discipline}</p>}
                </div>
              </div>

              {/* Banca */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label>Banca {!viewMode && <span className="text-destructive">*</span>}</Label>
                  {!viewMode && (
                    <button
                      type="button"
                      onClick={() => { setNewBancaName(''); setNewBancaSigla(''); setNewBancaOpen(true); }}
                      className="flex items-center gap-1 text-xs text-primary hover:underline"
                    >
                      <Plus className="h-3 w-3" />Nova banca
                    </button>
                  )}
                </div>
                {viewMode ? (
                  <p className="text-sm text-muted-foreground">{editing?.banca_name || '-'}</p>
                ) : (
                  <>
                    <Select
                      value={fBancaId || '__none__'}
                      onValueChange={v => { setFBancaId(v === '__none__' ? '' : v); setFErrors(e => ({ ...e, banca: '' })); }}
                    >
                      <SelectTrigger className={fErrors.banca ? 'border-destructive' : ''}>
                        <SelectValue placeholder="Selecione a banca..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Selecione a banca...</SelectItem>
                        {bancas.map(b => (
                          <SelectItem key={b.id} value={b.id}>
                            {b.name}{b.sigla ? ` (${b.sigla})` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {fErrors.banca && <p className="text-xs text-destructive">{fErrors.banca}</p>}
                  </>
                )}
              </div>

              {/* Concurso e ano */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_8rem] gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="q-concurso">
                    Concurso {!viewMode && <span className="text-xs text-muted-foreground font-normal">(opcional)</span>}
                  </Label>
                  {viewMode ? (
                    <p className="text-sm text-muted-foreground">{editing?.concurso || '-'}</p>
                  ) : (
                    <Input
                      id="q-concurso"
                      value={fConcurso}
                      maxLength={200}
                      placeholder="Ex.: TJ-MA, Prefeitura de São Luís"
                      onChange={e => setFConcurso(e.target.value)}
                    />
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="q-ano">
                    Ano {!viewMode && <span className="text-xs text-muted-foreground font-normal">(opcional)</span>}
                  </Label>
                  {viewMode ? (
                    <p className="text-sm text-muted-foreground tabular-nums">{editing?.ano ?? '-'}</p>
                  ) : (
                    <>
                      <Input
                        id="q-ano"
                        inputMode="numeric"
                        value={fAno}
                        maxLength={4}
                        placeholder="Ex.: 2024"
                        className={fErrors.ano ? 'border-destructive' : ''}
                        onChange={e => { setFAno(e.target.value.replace(/\D/g, '').slice(0, 4)); setFErrors(er => ({ ...er, ano: '' })); }}
                      />
                      {fErrors.ano && <p className="text-xs text-destructive">{fErrors.ano}</p>}
                    </>
                  )}
                </div>
              </div>

              {/* Tags */}
              <div className="space-y-1.5">
                <Label>
                  Tags <span className="text-xs text-muted-foreground font-normal">(opcional)</span>
                </Label>
                <TagMultiSelect
                  tags={tags}
                  selectedIds={fTagIds}
                  onChange={setFTagIds}
                  readOnly={viewMode}
                />
              </div>

              {/* Status */}
              <div className="flex items-center justify-between rounded-lg border border-border/60 px-4 py-3">
                <div>
                  <p className="text-sm font-medium">Ativo</p>
                  <p className="text-xs text-muted-foreground">Pergunta disponível nos simulados</p>
                </div>
                {viewMode ? (
                  <StatusBadge active={editing?.is_active ?? false} />
                ) : (
                  <Switch checked={fIsActive} onCheckedChange={setFIsActive} />
                )}
              </div>

              {/* Imagem */}
              {viewMode ? (
                editing?.image && (
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5"><ImageIcon className="h-3.5 w-3.5" />Imagem</Label>
                    <a href={editing.image} target="_blank" rel="noreferrer" title="Abrir em tamanho real" className="block rounded-lg border overflow-hidden bg-white">
                      <img src={editing.image} alt="Imagem da pergunta" className="w-full h-auto object-contain max-h-[70vh]" />
                    </a>
                  </div>
                )
              ) : (
                <div className="space-y-2">
                  <Label className="flex items-center gap-1.5">
                    <ImageIcon className="h-3.5 w-3.5" />
                    Imagem <span className="text-xs text-muted-foreground font-normal">(opcional)</span>
                  </Label>
                  {(() => {
                    const preview = fImagePreview || (fRemoverImagem ? null : (editing?.image ?? null));
                    return preview ? (
                      <div className="relative rounded-lg border overflow-hidden">
                        <img src={preview} alt="Preview" className="w-full h-auto object-contain max-h-[60vh] bg-white" />
                        {(fImageFile || editing?.image) && (
                          <button
                            type="button"
                            title="Remover imagem"
                            onClick={() => {
                              if (fImageFile) { setFImageFile(null); setFImagePreview(null); }
                              else setFRemoverImagem(true);
                            }}
                            className="absolute top-2 right-2 p-1 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <label className="absolute bottom-2 right-2 flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/50 text-white text-xs cursor-pointer hover:bg-black/70 transition-colors">
                          <Upload className="h-3 w-3" />Substituir
                          <input type="file" accept="image/*" className="hidden" onChange={e => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setFImageFile(file);
                            setFImagePreview(URL.createObjectURL(file));
                            e.target.value = '';
                          }} />
                        </label>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center gap-2 p-5 rounded-lg border-2 border-dashed border-border cursor-pointer hover:border-primary/50 hover:bg-muted/30 transition-colors">
                        <Upload className="h-5 w-5 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">Clique para selecionar imagem</span>
                        <input type="file" accept="image/*" className="hidden" onChange={e => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setFImageFile(file);
                          setFImagePreview(URL.createObjectURL(file));
                          e.target.value = '';
                        }} />
                      </label>
                    );
                  })()}
                </div>
              )}

              <Separator />

              {/* Alternativas */}
              {(viewMode ? editing?.type : fType) === 'multiple_choice' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Alternativas {!viewMode && <span className="text-destructive">*</span>}</Label>
                    {!viewMode && (
                      <span className="text-xs text-muted-foreground">Clique no círculo para marcar a correta. A imagem da opção é opcional.</span>
                    )}
                  </div>
                  <div className="space-y-2">
                    {(viewMode ? (editing?.options ?? []) : fOptions).map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={viewMode}
                          onClick={() => !viewMode && setCorrect(idx)}
                          className={`shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                            opt.is_correct
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border hover:border-primary/50'
                          } disabled:cursor-default`}
                        >
                          {opt.is_correct && <CheckCircle2 className="h-3.5 w-3.5" />}
                        </button>
                        <Input
                          placeholder={`Opção ${idx + 1}`}
                          value={opt.text}
                          onChange={e => updateOptText(idx, e.target.value)}
                          disabled={viewMode}
                          className={`flex-1 h-9 ${fErrors.options && !viewMode ? 'border-destructive' : ''}`}
                        />
                        {(() => {
                          const o = opt as OptionForm;
                          const src = viewMode
                            ? ((opt as OptionItem).image ?? null)
                            : (o.preview || (o.remover ? null : (o.image ?? null)));
                          return (
                            <>
                              {src && (
                                <div className="relative shrink-0">
                                  <a href={src} target="_blank" rel="noreferrer">
                                    <img src={src} alt={`Imagem da opção ${idx + 1}`} className={viewMode ? 'max-h-40 max-w-[16rem] rounded border object-contain bg-white' : 'h-9 w-12 rounded border object-contain bg-white'} />
                                  </a>
                                  {!viewMode && (
                                    <button
                                      type="button"
                                      title="Remover imagem da opção"
                                      onClick={() => setOptFile(idx, null)}
                                      className="absolute -top-1.5 -right-1.5 p-0.5 rounded-full bg-black/60 text-white hover:bg-black/80"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              )}
                              {!viewMode && (
                                <label
                                  title={src ? 'Trocar imagem da opção' : 'Adicionar imagem à opção'}
                                  className="shrink-0 p-1.5 rounded-md border border-border cursor-pointer text-muted-foreground hover:text-foreground hover:bg-muted/50"
                                >
                                  <ImageIcon className="h-4 w-4" />
                                  <input type="file" accept="image/*" className="hidden" onChange={e => {
                                    const file = e.target.files?.[0];
                                    if (file) setOptFile(idx, file);
                                    e.target.value = '';
                                  }} />
                                </label>
                              )}
                            </>
                          );
                        })()}
                        {!viewMode && fOptions.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeOption(idx)}
                            className="shrink-0 p-1 rounded-full hover:bg-destructive/10 hover:text-destructive transition-colors"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  {!viewMode && fOptions.length < 6 && (
                    <Button
                      type="button" variant="ghost" size="sm"
                      className="gap-1.5 text-muted-foreground hover:text-foreground"
                      onClick={addOption}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar opção
                    </Button>
                  )}
                  {fErrors.options && !viewMode && (
                    <p className="text-xs text-destructive">{fErrors.options}</p>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <Label>Alternativas</Label>
                  <div className="space-y-2">
                    {(viewMode ? (editing?.options ?? []) : fOptions).map((opt, idx) => (
                      <div key={idx} className="flex items-center gap-3 p-3 rounded-lg border border-border/60 bg-muted/30">
                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                          opt.is_correct ? 'border-primary bg-primary text-primary-foreground' : 'border-border'
                        }`}>
                          {opt.is_correct && <CheckCircle2 className="h-3 w-3" />}
                        </div>
                        <span className="text-sm">{opt.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              </>)}

              {/* API error */}
              {fErrors._api && !viewMode && (
                <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">
                  {fErrors._api}
                </div>
              )}

            </div>
          </ScrollArea>

          {/* Footer */}
          {!viewMode && (
            <div className="px-6 py-4 border-t border-border/60 bg-muted/20 shrink-0 flex items-center justify-end gap-3">
              <Button variant="outline" onClick={() => setSheetOpen(false)}>Cancelar</Button>
              <Button onClick={handleSave} disabled={saving} className="gap-2">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing ? 'Salvar Alterações' : 'Criar Pergunta'}
              </Button>
            </div>
          )}
          {viewMode && (
            <div className="px-6 py-4 border-t border-border/60 bg-muted/20 shrink-0 flex items-center justify-end gap-3">
              <Button variant="outline" onClick={() => setSheetOpen(false)}>Fechar</Button>
              <Button onClick={() => setViewMode(false)} className="gap-2">
                <Pencil className="h-4 w-4" />
                Editar
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* ── Dialog Nova Banca ── */}
      <Dialog open={newBancaOpen} onOpenChange={setNewBancaOpen}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              Nova Banca
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="nb-name">Nome <span className="text-destructive">*</span></Label>
              <Input
                id="nb-name"
                placeholder="Ex: CESPE / CEBRASPE"
                value={newBancaName}
                onChange={e => setNewBancaName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nb-sigla">Sigla <span className="text-destructive">*</span></Label>
              <Input
                id="nb-sigla"
                placeholder="Ex: CESPE"
                value={newBancaSigla}
                onChange={e => setNewBancaSigla(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewBancaOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreateBanca} disabled={newBancaSaving} className="gap-2">
              {newBancaSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              Criar Banca
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={v => !v && setDeleteTarget(null)}
        title="Excluir Pergunta"
        description={
          <>
            Deseja excluir a pergunta:{' '}
            <strong>&quot;{deleteTarget?.text?.slice(0, 80)}{(deleteTarget?.text?.length ?? 0) > 80 ? '…' : ''}&quot;</strong>?
            <br />
            Ela será removida logicamente e não aparecerá nos próximos simulados.
          </>
        }
        onConfirm={handleDelete}
        loading={deleting}
      />
    </Layout>
    </AdminGuard>
  );
}
