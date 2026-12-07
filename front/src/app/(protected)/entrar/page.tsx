'use client';

import { Suspense, useState, useRef, useEffect, useCallback, KeyboardEvent, ClipboardEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Zap, ArrowLeft, Loader2 } from 'lucide-react';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import type { LiveQuizDetail } from '@/types/liveQuiz';
import { isValidPin, normalizePin } from '@/lib/quizJoin';

export default function EntrarPage() {
  // useSearchParams precisa de Suspense no App Router
  return (
    <Suspense fallback={null}>
      <EntrarContent />
    </Suspense>
  );
}

function EntrarContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const autoJoinDone = useRef(false);
  const [loading, setLoading] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const code = digits.join('');
  const isComplete = code.length === 6 && digits.every(d => d !== '');

  function handleChange(index: number, value: string) {
    const char = value.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = char;
    setDigits(next);
    if (char && index < 5) {
      refs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        setDigits(next);
      } else if (index > 0) {
        refs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      refs.current[index + 1]?.focus();
    } else if (e.key === 'Enter' && isComplete) {
      handleJoin();
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = Array(6).fill('');
    pasted.split('').forEach((c, i) => { next[i] = c; });
    setDigits(next);
    const focusIdx = Math.min(pasted.length, 5);
    refs.current[focusIdx]?.focus();
  }

  const joinWithCode = useCallback(async (pin: string) => {
    if (!isValidPin(pin)) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/live-quiz/join-by-code/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: normalizePin(pin) }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.detail ?? 'Código inválido.');
        return;
      }
      const quiz = data as LiveQuizDetail;
      if (quiz.status === 'active') {
        router.push(`/meus-quizzes/${quiz.id}/jogar`);
      } else {
        router.push(`/meus-quizzes/${quiz.id}`);
      }
    } catch {
      toast.error('Erro de conexão. Tente novamente.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  function handleJoin() {
    if (isComplete) joinWithCode(code);
  }

  // Link do QR code / convite: /entrar?codigo=123456 → preenche e entra sozinho
  useEffect(() => {
    if (autoJoinDone.current) return;
    const fromUrl = normalizePin(searchParams.get('codigo') ?? searchParams.get('code'));
    if (!isValidPin(fromUrl)) return;
    autoJoinDone.current = true;
    setDigits(fromUrl.split(''));
    joinWithCode(fromUrl);
  }, [searchParams, joinWithCode]);

  return (
    <Layout>
      <div className="min-h-[calc(100vh-4rem)] flex flex-col items-center justify-center px-4">
        <div className="w-full max-w-md space-y-8">
          {/* Header */}
          <div className="text-center space-y-3">
            <div className="flex justify-center">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-lg">
                <Zap className="h-8 w-8 text-white" />
              </div>
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Entrar no Quiz</h1>
              <p className="text-muted-foreground mt-1">Digite o código de 6 dígitos fornecido pelo criador</p>
            </div>
          </div>

          {/* PIN Input */}
          <div className="bg-card border rounded-2xl p-8 shadow-sm space-y-6">
            <div className="flex items-center justify-center gap-2 sm:gap-3">
              {digits.map((digit, i) => (
                <input
                  key={i}
                  ref={el => { refs.current[i] = el; }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={e => handleChange(i, e.target.value)}
                  onKeyDown={e => handleKeyDown(i, e)}
                  onPaste={handlePaste}
                  onFocus={e => e.target.select()}
                  className={[
                    'w-11 h-14 sm:w-14 sm:h-16 text-center text-2xl sm:text-3xl font-bold rounded-xl border-2 outline-none transition-all',
                    'bg-background caret-transparent',
                    digit
                      ? 'border-primary text-primary bg-primary/5'
                      : 'border-border text-muted-foreground',
                    'focus:border-primary focus:ring-2 focus:ring-primary/20',
                  ].join(' ')}
                />
              ))}
            </div>

            <Button
              className="w-full h-12 text-base font-semibold bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white gap-2"
              disabled={!isComplete || loading}
              onClick={handleJoin}
            >
              {loading ? (
                <><Loader2 className="h-5 w-5 animate-spin" /> Entrando...</>
              ) : (
                <><Zap className="h-5 w-5" /> Entrar no Quiz</>
              )}
            </Button>
          </div>

          {/* Back */}
          <div className="text-center">
            <Button variant="ghost" className="gap-2 text-muted-foreground" onClick={() => router.back()}>
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </Button>
          </div>
        </div>
      </div>
    </Layout>
  );
}
