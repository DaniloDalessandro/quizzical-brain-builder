'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, CheckCircle2, Download, FileJson, FileSpreadsheet, History, Loader2, Undo2, Upload,
} from 'lucide-react';
import { toast } from 'sonner';

import { API } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/* ─── Tipos da API ─────────────────────────────────────────── */

type Situacao = 'valida' | 'erro' | 'repetida';

interface ItemPrevia {
  linha: number;
  enunciado: string;
  disciplina: string;
  tags: string[];
  correta: string;
  situacao: Situacao;
  motivos: string[];
}

interface Previa {
  totais: { total: number; validas: number; erros: number; repetidas: number };
  faltantes: { disciplinas: string[]; bancas: string[]; tags: string[] };
  pode_criar_faltantes: boolean;
  itens: ItemPrevia[];
}

interface Importacao {
  id: string;
  arquivo_nome: string;
  status: 'concluida' | 'falhou' | 'desfeita';
  status_nome: string;
  total: number;
  total_inseridas: number;
  total_ignoradas: number;
  total_erros: number;
  criado_em: string;
  criado_por_nome: string | null;
  pode_desfazer: boolean;
}

const URL_BASE = `${API}/simulados/questions/importacoes/`;
const ITENS_POR_PAGINA = 20;
const EXTENSOES = ['.xlsx', '.csv', '.json'];

const SITUACAO: Record<Situacao, { nome: string; classe: string }> = {
  valida:   { nome: 'Válida',   classe: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300' },
  erro:     { nome: 'Com erro', classe: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' },
  repetida: { nome: 'Repetida', classe: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' },
};

/* ─── Chamadas ─────────────────────────────────────────────── */

class ErroApi extends Error {
  constructor(mensagem: string, readonly previa: Previa | null = null) {
    super(mensagem);
  }
}

async function chamar<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { credentials: 'include', ...init });
  } catch {
    throw new ErroApi('Sem conexão com o servidor. Tente de novo.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new ErroApi(json?.detail || `O servidor respondeu ${res.status}.`, json?.previa ?? null);
  return json as T;
}

async function baixar(url: string, nome: string) {
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error();
    const endereco = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = endereco;
    link.download = nome;
    link.click();
    URL.revokeObjectURL(endereco);
  } catch {
    toast.error('Não foi possível baixar o arquivo. Tente de novo.');
  }
}

const mensagemDe = (err: unknown) => (err instanceof Error ? err.message : 'Erro inesperado.');
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/* ─── Peças ────────────────────────────────────────────────── */

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function Total({ nome, valor, ativo, onClick }: { nome: string; valor: number; ativo?: boolean; onClick?: () => void }) {
  const conteudo = (
    <>
      <span className="block text-xl font-bold tabular-nums">{valor}</span>
      <span className="block text-xs text-muted-foreground">{nome}</span>
    </>
  );
  const classe = 'rounded-lg border p-3 text-left';
  if (!onClick) return <div className={classe}>{conteudo}</div>;
  return (
    <button
      type="button" onClick={onClick} aria-pressed={ativo}
      className={cn(classe, 'transition-colors hover:bg-muted/50', ativo && 'border-primary bg-primary/5')}
    >
      {conteudo}
    </button>
  );
}

function SituacaoBadge({ situacao }: { situacao: Situacao }) {
  const { nome, classe } = SITUACAO[situacao];
  return <span className={cn('inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium', classe)}>{nome}</span>;
}

function Motivos({ item }: { item: ItemPrevia }) {
  if (!item.motivos.length) return null;
  return (
    <ul className="space-y-0.5 text-xs text-destructive">
      {item.motivos.map(m => <li key={m}>{m}</li>)}
    </ul>
  );
}

function Paginas({ pagina, total, onChange }: { pagina: number; total: number; onChange: (p: number) => void }) {
  if (total <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
      <Button size="sm" variant="outline" disabled={pagina === 0} onClick={() => onChange(pagina - 1)}>Anterior</Button>
      <span>Página {pagina + 1} de {total}</span>
      <Button size="sm" variant="outline" disabled={pagina >= total - 1} onClick={() => onChange(pagina + 1)}>Próxima</Button>
    </div>
  );
}

function TabelaPrevia({ itens }: { itens: ItemPrevia[] }) {
  const [pagina, setPagina] = useState(0);
  useEffect(() => { setPagina(0); }, [itens]);
  const visiveis = itens.slice(pagina * ITENS_POR_PAGINA, (pagina + 1) * ITENS_POR_PAGINA);

  if (!itens.length) {
    return <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhuma questão nesta situação.</p>;
  }
  return (
    <div className="space-y-3">
      {/* Celular: um cartão por questão */}
      <ul className="space-y-2 md:hidden">
        {visiveis.map(i => (
          <li key={i.linha} className="space-y-1.5 rounded-lg border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Linha {i.linha}</span>
              <SituacaoBadge situacao={i.situacao} />
            </div>
            <p className="line-clamp-3 whitespace-pre-line break-words">{i.enunciado || '-'}</p>
            <p className="break-words text-xs text-muted-foreground">
              {[i.disciplina, i.tags.join(', '), i.correta].filter(Boolean).join(' · ')}
            </p>
            <Motivos item={i} />
          </li>
        ))}
      </ul>

      <div className="hidden rounded-lg border md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Linha</TableHead>
              <TableHead>Enunciado</TableHead>
              <TableHead>Disciplina</TableHead>
              <TableHead>Tags</TableHead>
              <TableHead>Correta</TableHead>
              <TableHead>Situação</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visiveis.map(i => (
              <TableRow key={i.linha} className="align-top">
                <TableCell className="tabular-nums">{i.linha}</TableCell>
                <TableCell className="max-w-[280px]">
                  <p className="line-clamp-2 whitespace-pre-line break-words" title={i.enunciado}>{i.enunciado || '-'}</p>
                </TableCell>
                <TableCell className="max-w-[140px] break-words text-xs">{i.disciplina || '-'}</TableCell>
                <TableCell className="max-w-[140px] break-words text-xs">{i.tags.join(', ') || '-'}</TableCell>
                <TableCell className="max-w-[140px] break-words text-xs">{i.correta || '-'}</TableCell>
                <TableCell className="max-w-[240px] space-y-1">
                  <SituacaoBadge situacao={i.situacao} />
                  <Motivos item={i} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Paginas pagina={pagina} total={Math.ceil(itens.length / ITENS_POR_PAGINA)} onChange={setPagina} />
    </div>
  );
}

/* ─── Histórico ────────────────────────────────────────────── */

function Historico({ onDesfeita }: { onDesfeita: () => void }) {
  const [dados, setDados] = useState<{ count: number; page_size: number; results: Importacao[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pagina, setPagina] = useState(0);
  const [alvo, setAlvo] = useState<Importacao | null>(null);
  const [desfazendo, setDesfazendo] = useState(false);

  const carregar = useCallback(async () => {
    setErro(null);
    setDados(null);
    try {
      setDados(await chamar(`${URL_BASE}?page=${pagina + 1}`));
    } catch (err) {
      setErro(mensagemDe(err));
    }
  }, [pagina]);
  useEffect(() => { carregar(); }, [carregar]);

  const desfazer = async () => {
    if (!alvo) return;
    setDesfazendo(true);
    try {
      await chamar(`${URL_BASE}${alvo.id}/desfazer/`, { method: 'POST' });
      toast.success('Importação desfeita.');
      onDesfeita();
    } catch (err) {
      toast.error(mensagemDe(err));
    } finally {
      setDesfazendo(false);
      setAlvo(null);
      carregar();
    }
  };

  if (erro) {
    return (
      <div className="space-y-3">
        <Aviso>{erro}</Aviso>
        <Button variant="outline" onClick={carregar}>Tentar de novo</Button>
      </div>
    );
  }
  if (!dados) return <div className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-20 w-full" />)}</div>;
  if (!dados.results.length) {
    return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Nenhuma importação feita ainda.</p>;
  }
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {dados.results.map(i => (
          <li key={i.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-all font-medium">{i.arquivo_nome}</span>
                <Badge variant={i.status === 'falhou' ? 'destructive' : i.status === 'desfeita' ? 'outline' : 'secondary'}>{i.status_nome}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {new Date(i.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                {i.criado_por_nome && ` · ${i.criado_por_nome}`}
              </p>
              <p className="text-xs text-muted-foreground">
                {i.total} no arquivo · {plural(i.total_inseridas, 'inserida', 'inseridas')} · {plural(i.total_ignoradas, 'ignorada', 'ignoradas')} · {plural(i.total_erros, 'erro', 'erros')}
              </p>
              {i.status === 'concluida' && !i.pode_desfazer && (
                <p className="text-xs text-muted-foreground">Não dá para desfazer: há questão já respondida ou usada em simulado.</p>
              )}
            </div>
            {i.status !== 'falhou' && (
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => baixar(`${URL_BASE}${i.id}/relatorio/`, 'relatorio-importacao.csv')}>
                  <Download className="h-3.5 w-3.5" />Relatório
                </Button>
                {i.pode_desfazer && (
                  <Button size="sm" variant="outline" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => setAlvo(i)}>
                    <Undo2 className="h-3.5 w-3.5" />Desfazer
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <Paginas pagina={pagina} total={Math.ceil(dados.count / dados.page_size)} onChange={setPagina} />

      <AlertDialog open={!!alvo} onOpenChange={aberto => { if (!aberto && !desfazendo) setAlvo(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desfazer esta importação?</AlertDialogTitle>
            <AlertDialogDescription>
              As questões de &quot;{alvo?.arquivo_nome}&quot; ({alvo?.total_inseridas}) serão excluídas do banco.
              Disciplinas, bancas e tags criadas na importação continuam no cadastro.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={desfazendo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={e => { e.preventDefault(); desfazer(); }} disabled={desfazendo}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {desfazendo && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Desfazer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ─── Diálogo ──────────────────────────────────────────────── */

export function ImportarQuestoesDialog({ onSuccess }: { onSuccess: () => void }) {
  const idArquivo = useId();
  const idCriar = useId();
  const [aberto, setAberto] = useState(false);
  const [aba, setAba] = useState('importar');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [resultado, setResultado] = useState<Importacao | null>(null);
  const [criarFaltantes, setCriarFaltantes] = useState(false);
  const [filtro, setFiltro] = useState<Situacao | 'todas'>('todas');
  const [ocupado, setOcupado] = useState<'previa' | 'gravando' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  // Identifica esta importação: reenviar com a mesma chave não duplica questões.
  const chave = useRef('');

  const recomecar = () => {
    setArquivo(null); setPrevia(null); setResultado(null); setCriarFaltantes(false);
    setFiltro('todas'); setErro(null);
  };

  const mudarAberto = (abrir: boolean) => {
    if (ocupado === 'gravando') return;
    if (abrir) { recomecar(); setAba('importar'); }
    setAberto(abrir);
  };

  const enviar = <T,>(url: string, file: File, campos: Record<string, string>) => {
    const corpo = new FormData();
    corpo.append('arquivo', file);
    Object.entries(campos).forEach(([k, v]) => corpo.append(k, v));
    return chamar<T>(url, { method: 'POST', body: corpo });
  };

  const verPrevia = async (file: File, criar: boolean) => {
    setOcupado('previa');
    setErro(null);
    try {
      setPrevia(await enviar<Previa>(`${URL_BASE}previa/`, file, { criar_faltantes: String(criar) }));
      setCriarFaltantes(criar);
    } catch (err) {
      setErro(mensagemDe(err));
    } finally {
      setOcupado(null);
    }
  };

  const escolher = (file: File | undefined) => {
    if (!file || ocupado) return;
    if (!EXTENSOES.some(e => file.name.toLowerCase().endsWith(e))) {
      setErro('Formato não aceito. Envie um arquivo .xlsx, .csv ou .json.');
      return;
    }
    chave.current = crypto.randomUUID();
    setArquivo(file);
    setPrevia(null);
    setFiltro('todas');
    verPrevia(file, false);
  };

  const confirmar = async () => {
    if (!arquivo || !previa || ocupado) return;
    setOcupado('gravando');
    setErro(null);
    try {
      const feita = await enviar<Importacao>(URL_BASE, arquivo, {
        chave: chave.current,
        criar_faltantes: String(criarFaltantes),
        somente_validas: String(previa.totais.validas < previa.totais.total),
      });
      setResultado(feita);
      onSuccess();
    } catch (err) {
      setErro(mensagemDe(err));
      if (err instanceof ErroApi && err.previa) setPrevia(err.previa);
    } finally {
      setOcupado(null);
    }
  };

  const itens = useMemo(
    () => (previa?.itens ?? []).filter(i => filtro === 'todas' || i.situacao === filtro),
    [previa, filtro],
  );
  const faltantes = previa
    ? ([['Disciplinas', previa.faltantes.disciplinas], ['Bancas', previa.faltantes.bancas], ['Tags', previa.faltantes.tags]] as const)
        .filter(([, nomes]) => nomes.length > 0)
    : [];
  const temProblema = !!previa && previa.totais.validas < previa.totais.total;

  return (
    <>
      <Button variant="outline" className="gap-2 shadow-sm" onClick={() => mudarAberto(true)}>
        <Upload className="h-4 w-4" />Importar questões
      </Button>

      <Dialog open={aberto} onOpenChange={mudarAberto}>
        <DialogContent
          className="flex max-h-[calc(100dvh-2rem)] max-w-5xl flex-col gap-0 overflow-hidden p-0"
          onInteractOutside={e => e.preventDefault()}
        >
          <DialogHeader className="shrink-0 border-b px-4 py-4 pr-12 sm:px-6">
            <DialogTitle>Importar questões</DialogTitle>
            <DialogDescription>Cadastre várias questões de uma vez por planilha ou JSON.</DialogDescription>
          </DialogHeader>

          <Tabs value={aba} onValueChange={setAba} className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 px-4 pt-4 sm:px-6">
              <TabsList>
                <TabsTrigger value="importar" disabled={!!ocupado} className="gap-1.5"><Upload className="h-3.5 w-3.5" />Importar</TabsTrigger>
                <TabsTrigger value="historico" disabled={!!ocupado} className="gap-1.5"><History className="h-3.5 w-3.5" />Histórico</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="historico" className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-2 sm:px-6">
              <Historico onDesfeita={onSuccess} />
            </TabsContent>

            <TabsContent value="importar" className="mt-2 min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-2 sm:px-6">
              <div className="space-y-5">
                {erro && <Aviso>{erro}</Aviso>}

                {/* 1. Envio */}
                {!previa && !resultado && (
                  <>
                    <section className="space-y-2">
                      <h3 className="text-sm font-semibold">1. Baixe o modelo e preencha</h3>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" className="gap-2" onClick={() => baixar(`${URL_BASE}modelo/?tipo=xlsx`, 'modelo-questoes.xlsx')}>
                          <FileSpreadsheet className="h-4 w-4" />Modelo .xlsx
                        </Button>
                        <Button variant="outline" size="sm" className="gap-2" onClick={() => baixar(`${URL_BASE}modelo/?tipo=json`, 'modelo-questoes.json')}>
                          <FileJson className="h-4 w-4" />Modelo .json
                        </Button>
                      </div>
                    </section>
                    <section className="space-y-2">
                      <h3 className="text-sm font-semibold">2. Envie o arquivo</h3>
                      <label
                        htmlFor={idArquivo}
                        onDragOver={e => { e.preventDefault(); setArrastando(true); }}
                        onDragLeave={() => setArrastando(false)}
                        onDrop={e => { e.preventDefault(); setArrastando(false); escolher(e.dataTransfer.files[0]); }}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40',
                          arrastando && 'border-primary bg-primary/5',
                          ocupado && 'pointer-events-none opacity-70',
                        )}
                      >
                        {ocupado
                          ? <Loader2 className="h-8 w-8 animate-spin text-primary" />
                          : <Upload className="h-8 w-8 text-muted-foreground" />}
                        <span className="text-sm font-medium" aria-live="polite">
                          {ocupado ? `Conferindo ${arquivo?.name}…` : 'Clique para escolher ou arraste o arquivo aqui'}
                        </span>
                        <span className="text-xs text-muted-foreground">.xlsx, .csv ou .json. Nada é gravado antes de você confirmar.</span>
                        <input
                          id={idArquivo} type="file" accept={EXTENSOES.join(',')} className="sr-only" disabled={!!ocupado}
                          onChange={e => { escolher(e.target.files?.[0]); e.target.value = ''; }}
                        />
                      </label>
                    </section>
                  </>
                )}

                {/* 2. Prévia */}
                {previa && !resultado && (
                  <>
                    <p className="break-all text-sm text-muted-foreground">Prévia de <strong className="text-foreground">{arquivo?.name}</strong>. Nada foi gravado ainda.</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <Total nome="Total" valor={previa.totais.total} ativo={filtro === 'todas'} onClick={() => setFiltro('todas')} />
                      <Total nome="Válidas" valor={previa.totais.validas} ativo={filtro === 'valida'} onClick={() => setFiltro('valida')} />
                      <Total nome="Com erro" valor={previa.totais.erros} ativo={filtro === 'erro'} onClick={() => setFiltro('erro')} />
                      <Total nome="Repetidas" valor={previa.totais.repetidas} ativo={filtro === 'repetida'} onClick={() => setFiltro('repetida')} />
                    </div>

                    {faltantes.length > 0 && (
                      <div className="space-y-2 rounded-lg border p-3">
                        <div className="flex items-center justify-between gap-3">
                          <Label htmlFor={idCriar} className="font-semibold">Criar as que faltam</Label>
                          <Switch
                            id={idCriar} checked={criarFaltantes}
                            disabled={!!ocupado || !previa.pode_criar_faltantes}
                            onCheckedChange={v => { if (arquivo) verPrevia(arquivo, v); }}
                          />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {previa.pode_criar_faltantes
                            ? criarFaltantes ? 'Serão criadas ao confirmar:' : 'Não existem no cadastro. Ligue para criar ao confirmar:'
                            : 'Não existem no cadastro, e você não tem permissão para criar:'}
                        </p>
                        <ul className="max-h-32 space-y-1 overflow-y-auto text-sm">
                          {faltantes.map(([nome, lista]) => (
                            <li key={nome} className="break-words"><strong>{nome}:</strong> {lista.join(', ')}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className={cn('transition-opacity', ocupado === 'previa' && 'pointer-events-none opacity-50')}>
                      <TabelaPrevia itens={itens} />
                    </div>
                  </>
                )}

                {/* 3. Resultado */}
                {resultado && (
                  <div className="space-y-5 py-2">
                    <div className="flex items-center gap-3" role="status">
                      <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-600" />
                      <div>
                        <p className="font-semibold">Importação concluída</p>
                        <p className="break-all text-sm text-muted-foreground">{resultado.arquivo_nome}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <Total nome="Inseridas" valor={resultado.total_inseridas} />
                      <Total nome="Ignoradas" valor={resultado.total_ignoradas} />
                      <Total nome="Erros" valor={resultado.total_erros} />
                    </div>
                  </div>
                )}
              </div>
            </TabsContent>

            {aba === 'importar' && (previa || resultado) && (
              <div className="flex shrink-0 flex-col-reverse gap-2 border-t px-4 py-3 sm:flex-row sm:justify-end sm:px-6">
                {resultado ? (
                  <>
                    <Button variant="outline" className="gap-2" onClick={() => baixar(`${URL_BASE}${resultado.id}/relatorio/`, 'relatorio-importacao.csv')}>
                      <Download className="h-4 w-4" />Baixar relatório .csv
                    </Button>
                    <Button variant="outline" className="gap-2" onClick={recomecar}><Upload className="h-4 w-4" />Importar outro arquivo</Button>
                    <Button onClick={() => mudarAberto(false)}>Fechar</Button>
                  </>
                ) : previa && (
                  <>
                    <Button variant="outline" disabled={!!ocupado} onClick={recomecar}>Cancelar</Button>
                    <Button disabled={!!ocupado || previa.totais.validas === 0} onClick={confirmar} className="gap-2">
                      {ocupado === 'gravando' && <Loader2 className="h-4 w-4 animate-spin" />}
                      {ocupado === 'gravando'
                        ? 'Importando…'
                        : previa.totais.validas === 0
                          ? 'Nenhuma questão válida'
                          : temProblema
                            ? `Importar só as válidas (${previa.totais.validas})`
                            : `Importar ${plural(previa.totais.validas, 'questão', 'questões')}`}
                    </Button>
                  </>
                )}
              </div>
            )}
          </Tabs>
        </DialogContent>
      </Dialog>
    </>
  );
}
