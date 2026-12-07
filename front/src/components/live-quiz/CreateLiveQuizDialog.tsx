'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Loader2, X, Check, Users, BookOpen, Minus, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { API } from '@/lib/api';
import type { LiveQuizDetail, LiveQuizSummary, QuizDiscipline } from '@/types/liveQuiz';

interface User {
  id: string;
  email: string;
  name: string;
}

interface SelectedDiscipline extends QuizDiscipline {
  question_count: number;
}

interface Props {
  open: boolean;
  editQuiz: LiveQuizSummary | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function CreateLiveQuizDialog({ open, editQuiz, onClose, onSaved }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [creatorParticipates, setCreatorParticipates] = useState(true);
  const [pauseBetween, setPauseBetween] = useState(false);
  const [timePerQuestion, setTimePerQuestion] = useState(30);
  const [winnerCount, setWinnerCount] = useState(3);
  const [advanceMode, setAdvanceMode] = useState<'first_to_answer' | 'timed'>('timed');
  const [selectedDisciplines, setSelectedDisciplines] = useState<SelectedDiscipline[]>([]);
  const [invitedUsers, setInvitedUsers] = useState<User[]>([]);

  const [disciplines, setDisciplines] = useState<QuizDiscipline[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [discSearch, setDiscSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [error, setError] = useState('');
  // Disciplinas/quantidades como estavam ao abrir a edição: só reenvia se mudarem
  // (reenviar sorteia as questões de novo).
  const originalDisciplinesRef = useRef<string>('');

  const isEdit = !!editQuiz;
  const totalQuestions = selectedDisciplines.reduce((s, d) => s + d.question_count, 0);

  useEffect(() => {
    if (!open) return;
    fetch(`${API}/simulados/catalog/disciplines/?all=0`, { credentials: 'include' })
      .then(r => r.json())
      .then(d => setDisciplines(Array.isArray(d) ? d : (d.results ?? [])))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    fetch(`${API}/live-quiz/users/search/`, { credentials: 'include' })
      .then(r => r.json())
      .then(d => {
        const arr = Array.isArray(d) ? d : [];
        setUsers(arr.map((u: { id: string; email: string; name: string }) => ({
          id: u.id, email: u.email, name: u.name || u.email,
        })));
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (editQuiz && open) {
      setName(editQuiz.name.toUpperCase());
      setTimePerQuestion(editQuiz.time_per_question);
      setAdvanceMode(editQuiz.advance_mode);
      setSelectedDisciplines([]);
      setStep(1);
      // A listagem não traz tudo: busca o detalhe para carregar os valores salvos
      let cancelled = false;
      setLoadingEdit(true);
      fetch(`${API}/live-quiz/${editQuiz.id}/`, { credentials: 'include' })
        .then(r => (r.ok ? r.json() : Promise.reject()))
        .then((d: LiveQuizDetail) => {
          if (cancelled) return;
          const counts = new Map((d.discipline_counts ?? []).map(c => [c.id, c.question_count]));
          const selected = d.disciplines.map(disc => ({ ...disc, question_count: counts.get(disc.id) ?? 10 }));
          originalDisciplinesRef.current = JSON.stringify(selected.map(s => [s.id, s.question_count]).sort());
          setName(d.name.toUpperCase());
          setTimePerQuestion(d.time_per_question);
          setAdvanceMode(d.advance_mode);
          setCreatorParticipates(d.creator_participates);
          setPauseBetween(d.pause_between_questions);
          setWinnerCount(d.winner_count);
          setSelectedDisciplines(selected);
        })
        .catch(() => { if (!cancelled) setError('Não foi possível carregar o quiz para edição.'); })
        .finally(() => { if (!cancelled) setLoadingEdit(false); });
      return () => { cancelled = true; };
    } else if (!open) {
      setName('');
      setCreatorParticipates(true);
      setPauseBetween(false);
      setTimePerQuestion(30);
      setWinnerCount(3);
      setAdvanceMode('timed');
      setSelectedDisciplines([]);
      setInvitedUsers([]);
      setError('');
      setUserSearch('');
      setDiscSearch('');
      setStep(1);
      setLoadingEdit(false);
      originalDisciplinesRef.current = '';
    }
  }, [editQuiz, open]);

  const toggleDiscipline = useCallback((disc: QuizDiscipline) => {
    setSelectedDisciplines(prev =>
      prev.some(d => d.id === disc.id)
        ? prev.filter(d => d.id !== disc.id)
        : [...prev, { ...disc, question_count: 10 }]
    );
  }, []);

  const updateDisciplineCount = useCallback((id: string, delta: number) => {
    setSelectedDisciplines(prev =>
      prev.map(d => d.id === id ? { ...d, question_count: Math.max(1, d.question_count + delta) } : d)
    );
  }, []);

  const setDisciplineCount = useCallback((id: string, value: number) => {
    setSelectedDisciplines(prev =>
      prev.map(d => d.id === id ? { ...d, question_count: Math.max(1, value || 1) } : d)
    );
  }, []);

  const toggleUser = useCallback((u: User) => {
    setInvitedUsers(prev =>
      prev.some(x => x.id === u.id) ? prev.filter(x => x.id !== u.id) : [...prev, u]
    );
  }, []);

  const validateStep1 = () => {
    if (!name.trim()) { setError('Nome é obrigatório.'); return false; }
    if (selectedDisciplines.length === 0) { setError('Selecione ao menos um conteúdo.'); return false; }
    if (timePerQuestion < 5) { setError('Tempo mínimo por pergunta: 5 segundos.'); return false; }
    setError('');
    return true;
  };

  const handleNext = () => {
    if (validateStep1()) setStep(2);
  };

  const handleSave = async () => {
    setError('');
    setSaving(true);
    try {
      const disciplinesPayload = selectedDisciplines.map(d => ({ id: d.id, question_count: d.question_count }));
      const payload: Record<string, unknown> = {
        name: name.trim().toUpperCase(),
        disciplines: disciplinesPayload,
        time_per_question: timePerQuestion,
        advance_mode: advanceMode,
        pause_between_questions: pauseBetween,
        creator_participates: creatorParticipates,
        winner_count: winnerCount,
      };
      if (isEdit) {
        // A edição não tem a etapa de convites: não envia a lista para não apagar os convites.
        const current = JSON.stringify(disciplinesPayload.map(d => [d.id, d.question_count]).sort());
        if (current === originalDisciplinesRef.current) delete payload.disciplines;
      } else {
        payload.invited_user_ids = invitedUsers.map(u => u.id);
      }

      const url = isEdit ? `${API}/live-quiz/${editQuiz!.id}/` : `${API}/live-quiz/`;
      const method = isEdit ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = typeof data === 'string' ? data
          : data.detail ?? data.non_field_errors?.[0] ?? JSON.stringify(data);
        throw new Error(msg);
      }

      toast.success(isEdit ? 'Quiz atualizado!' : 'Quiz criado!');
      onSaved();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const filteredDiscs = disciplines.filter(d =>
    d.name.toLowerCase().includes(discSearch.toLowerCase())
  );
  const filteredUsers = userSearch
    ? users.filter(u =>
        u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
        u.email.toLowerCase().includes(userSearch.toLowerCase())
      )
    : users;

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-[720px] max-h-[90vh] flex flex-col p-0 gap-0">
        {/* Header with step indicator */}
        <DialogHeader className="px-6 pt-5 pb-4 border-b shrink-0">
          <DialogTitle className="text-base mb-3">
            {isEdit ? 'Editar Quiz' : 'Novo Quiz ao Vivo'}
          </DialogTitle>
          {!isEdit && (
            <div className="flex items-center gap-3">
              {/* Step 1 */}
              <span className={cn(
                'flex items-center gap-2 text-xs font-bold',
                step === 1 ? 'text-primary' : 'text-muted-foreground',
              )}>
                <span className={cn(
                  'w-[22px] h-[22px] rounded-full flex items-center justify-center text-[11px] font-bold',
                  step === 1
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-primary/20 text-primary',
                )}>1</span>
                Configurações
              </span>
              {/* Divider */}
              <div className="flex-1 h-0.5 bg-border" />
              {/* Step 2 */}
              <span className={cn(
                'flex items-center gap-2 text-xs font-bold',
                step === 2 ? 'text-primary' : 'text-muted-foreground',
              )}>
                <span className={cn(
                  'w-[22px] h-[22px] rounded-full flex items-center justify-center text-[11px] font-bold',
                  step === 2
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground',
                )}>2</span>
                Participantes
              </span>
            </div>
          )}
        </DialogHeader>

        {/* Body */}
        <div className="flex-1 overflow-y-auto min-h-0 px-6 py-5 flex flex-col gap-[18px]">
          {/* ─── Step 1 ─── */}
          {(step === 1 || isEdit) && (
            <>
              {/* Nome */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-bold text-foreground">
                  Nome do quiz <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="Ex: Quiz de Direito Constitucional"
                  value={name}
                  onChange={e => setName(e.target.value.toUpperCase())}
                  maxLength={200}
                  className="h-10 rounded-[10px] bg-muted/35"
                />
              </div>

              {/* Checkboxes */}
              <div className="grid grid-cols-2 gap-3.5">
                <label className="flex items-start gap-2.5 px-3.5 py-3 rounded-[10px] border bg-muted/35 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={creatorParticipates}
                    onChange={e => setCreatorParticipates(e.target.checked)}
                    className="w-4 h-4 accent-primary shrink-0 mt-0.5"
                  />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[13px] font-semibold text-foreground leading-tight">Eu vou participar</span>
                    <span className="text-[11px] text-muted-foreground leading-snug">Você responde às questões e aparece no ranking</span>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 px-3.5 py-3 rounded-[10px] border bg-muted/35 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pauseBetween}
                    onChange={e => setPauseBetween(e.target.checked)}
                    className="w-4 h-4 accent-primary shrink-0 mt-0.5"
                  />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[13px] font-semibold text-foreground leading-tight">Pausa entre questões</span>
                    <span className="text-[11px] text-muted-foreground leading-snug">Exibe ranking parcial; você avança manualmente</span>
                  </div>
                </label>
              </div>

              {/* Tempo + Vencedores */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-foreground">
                    Tempo por pergunta (s) <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="number"
                    min={5}
                    max={300}
                    value={timePerQuestion}
                    onChange={e => setTimePerQuestion(Math.max(5, parseInt(e.target.value) || 30))}
                    className="h-10 rounded-[10px] bg-muted/35"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-bold text-foreground">Qtd. de vencedores</label>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={winnerCount}
                    onChange={e => setWinnerCount(Math.max(1, parseInt(e.target.value) || 1))}
                    className="h-10 rounded-[10px] bg-muted/35"
                  />
                </div>
              </div>

              {/* Modo de avanço */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-bold text-foreground">
                  Modo de avanço <span className="text-destructive">*</span>
                </label>
                <Select value={advanceMode} onValueChange={v => setAdvanceMode(v as typeof advanceMode)}>
                  <SelectTrigger className="h-10 rounded-[10px] bg-muted/35">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="timed">Aguardar o tempo</SelectItem>
                    <SelectItem value="first_to_answer">Primeiro a responder</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Conteúdos */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-[12.5px] font-bold text-foreground flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5" />
                    Conteúdos <span className="text-destructive">*</span>
                  </label>
                  {selectedDisciplines.length > 0 && (
                    <span className="text-[11.5px] text-muted-foreground">{selectedDisciplines.length} selecionado(s)</span>
                  )}
                </div>

                {/* Chips of selected disciplines */}
                {selectedDisciplines.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    {selectedDisciplines.map(d => (
                      <div key={d.id} className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-[9px] bg-muted/50">
                        <span className="flex-1 text-[12.5px] font-semibold truncate">{d.name}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => updateDisciplineCount(d.id, -1)}
                            className="h-6 w-6 flex items-center justify-center rounded border hover:bg-muted"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <Input
                            type="number"
                            min={1}
                            value={d.question_count}
                            onChange={e => setDisciplineCount(d.id, parseInt(e.target.value))}
                            className="h-[30px] w-14 text-center px-1 text-[12.5px] font-bold rounded-[7px]"
                          />
                          <button
                            onClick={() => updateDisciplineCount(d.id, 1)}
                            className="h-6 w-6 flex items-center justify-center rounded border hover:bg-muted"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <button
                          onClick={() => toggleDiscipline(d)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <p className="text-[11.5px] text-muted-foreground">
                      Total: <strong className="text-foreground">{totalQuestions}</strong> questões neste quiz
                    </p>
                  </div>
                )}

                <Input
                  placeholder="Buscar conteúdo..."
                  value={discSearch}
                  onChange={e => setDiscSearch(e.target.value)}
                  className="h-9 rounded-[9px] bg-muted/35"
                />
                <div className="h-[120px] overflow-y-auto border rounded-[9px] p-1 flex flex-col gap-0.5">
                  {filteredDiscs.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">Nenhum conteúdo encontrado.</p>
                  ) : filteredDiscs.map(d => {
                    const sel = selectedDisciplines.some(x => x.id === d.id);
                    return (
                      <button
                        key={d.id}
                        onClick={() => toggleDiscipline(d)}
                        className={cn(
                          'w-full flex items-center gap-2 px-2.5 py-2 rounded-[7px] text-[12.5px] text-left transition-colors',
                          sel ? 'bg-primary/10 text-primary' : 'hover:bg-muted',
                        )}
                      >
                        <Check className={cn('h-3 w-3 shrink-0', sel ? 'opacity-100' : 'opacity-0')} />
                        <span className="flex-1">{d.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ─── Step 2 ─── */}
          {step === 2 && !isEdit && (
            <>
              {/* Invite participants */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <label className="text-[12.5px] font-bold text-foreground flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" />
                    Convidar participantes
                  </label>
                  {invitedUsers.length > 0 && (
                    <span className="text-[11.5px] text-muted-foreground">{invitedUsers.length} convidado(s)</span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Opcional: convide participantes específicos, ou deixe em branco para permitir ingresso por código.
                </p>

                {invitedUsers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {invitedUsers.map(u => (
                      <span key={u.id} className="flex items-center gap-1 text-[11.5px] font-semibold px-2.5 py-1 rounded-full bg-muted">
                        {u.name}
                        <button onClick={() => toggleUser(u)} className="text-muted-foreground hover:text-destructive">
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <Input
                  placeholder="Buscar usuário..."
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  className="h-9 rounded-[9px] bg-muted/35"
                />
                <div className="h-[220px] overflow-y-auto border rounded-[9px] p-1 flex flex-col gap-0.5">
                  {filteredUsers.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">Nenhum usuário encontrado.</p>
                  ) : filteredUsers.map(u => {
                    const sel = invitedUsers.some(x => x.id === u.id);
                    return (
                      <button
                        key={u.id}
                        onClick={() => toggleUser(u)}
                        className={cn(
                          'w-full flex items-center gap-2 px-2.5 py-2 rounded-[7px] text-[12.5px] text-left transition-colors',
                          sel ? 'bg-primary/10 text-primary' : 'hover:bg-muted',
                        )}
                      >
                        <Check className={cn('h-3 w-3 shrink-0', sel ? 'opacity-100' : 'opacity-0')} />
                        <span className="flex-1 truncate">{u.name}</span>
                        <span className="text-[11px] text-muted-foreground truncate ml-auto">{u.email}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {error && (
            <p className="text-[12.5px] text-destructive bg-destructive/8 px-3 py-2 rounded-[8px]">{error}</p>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="px-6 pb-6 pt-4 border-t shrink-0 gap-2">
          {step === 1 || isEdit ? (
            <>
              <Button variant="outline" onClick={onClose} disabled={saving}
                className="h-[38px] rounded-[9px]">
                Cancelar
              </Button>
              {isEdit ? (
                <Button onClick={handleSave} disabled={saving || loadingEdit}
                  className="h-[38px] rounded-[9px] gap-2">
                  {(saving || loadingEdit) && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar alterações
                </Button>
              ) : (
                <Button onClick={handleNext}
                  className="h-[38px] rounded-[9px]">
                  Avançar
                </Button>
              )}
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => { setStep(1); setError(''); }}
                disabled={saving} className="h-[38px] rounded-[9px]">
                Voltar
              </Button>
              <Button onClick={handleSave} disabled={saving}
                className="h-[38px] rounded-[9px] gap-2 bg-gradient-to-r from-primary to-accent text-white border-0">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Criar Quiz
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
