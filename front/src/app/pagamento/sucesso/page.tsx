'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle, Loader2, XCircle, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { API } from '@/lib/api';

// Pix pode levar alguns segundos para compensar: tenta de novo a cada 5 s
// por até 3 minutos. Depois disso o webhook ainda ativa sozinho.
const PIX_RETRY_MS  = 5000;
const PIX_MAX_TRIES = 36;

type State = 'confirming' | 'waiting_pix' | 'done' | 'expired' | 'error';

export default function PagamentoSucessoPage() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const sessionId    = searchParams.get('session_id');

  const [state,  setState]  = useState<State>('confirming');
  const [plan,   setPlan]   = useState('');
  const [method, setMethod] = useState('card');
  const [tries,  setTries]  = useState(0);

  const confirm = useCallback(async () => {
    if (!sessionId) { setState('error'); return; }

    try {
      const res = await fetch(`${API}/accounts/payments/confirm/`, {
        method:      'POST',
        credentials: 'include',
        headers:     { 'Content-Type': 'application/json' },
        body:        JSON.stringify({ session_id: sessionId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPlan(data.plan || '');
        setMethod(data.method || 'card');
        setState('done');
      } else if (res.status === 402 && data.method === 'pix') {
        setMethod('pix');
        setState(data.pending ? 'waiting_pix' : 'expired');
      } else {
        setState('error');
      }
    } catch {
      setState('error');
    }
  }, [sessionId]);

  useEffect(() => { confirm(); }, [confirm]);

  // Pix aguardando compensação: consulta de novo
  useEffect(() => {
    if (state !== 'waiting_pix' || tries >= PIX_MAX_TRIES) return;
    const t = setTimeout(() => { setTries(n => n + 1); confirm(); }, PIX_RETRY_MS);
    return () => clearTimeout(t);
  }, [state, tries, confirm]);

  // Auto-redirect to dashboard after success
  useEffect(() => {
    if (state !== 'done') return;
    const t = setTimeout(() => router.replace('/dashboard'), 5000);
    return () => clearTimeout(t);
  }, [state, router]);

  const PLAN_LABELS: Record<string, string> = {
    monthly:   'Mensal',
    quarterly: 'Trimestral',
    yearly:    'Anual',
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="max-w-md w-full text-center space-y-6">

        {state === 'confirming' && (
          <>
            <Loader2 className="h-16 w-16 text-primary animate-spin mx-auto" />
            <h1 className="text-2xl font-bold">Confirmando pagamento...</h1>
            <p className="text-muted-foreground">Aguarde um momento.</p>
          </>
        )}

        {state === 'done' && (
          <>
            <div className="w-24 h-24 rounded-full bg-green-100 flex items-center justify-center mx-auto">
              <CheckCircle className="h-14 w-14 text-green-500" />
            </div>
            <h1 className="text-3xl font-bold">Pagamento confirmado!</h1>
            <p className="text-muted-foreground">
              {method === 'pix'
                ? `Plano ${PLAN_LABELS[plan] ?? plan} liberado. Pagamento via Pix, sem renovação automática.`
                : plan
                  ? `Assinatura ${PLAN_LABELS[plan] ?? plan} ativada com sucesso.`
                  : 'Sua assinatura foi ativada com sucesso.'}
            </p>
            <p className="text-sm text-muted-foreground">
              Redirecionando para o painel em 5 segundos...
            </p>
            <Button onClick={() => router.replace('/dashboard')} className="w-full">
              Ir para o painel agora
            </Button>
          </>
        )}

        {state === 'waiting_pix' && (
          <>
            <div className="w-24 h-24 rounded-full bg-violet-50 flex items-center justify-center mx-auto">
              <QrCode className="h-12 w-12 text-violet-600" />
            </div>
            <h1 className="text-2xl font-bold">Aguardando o Pix</h1>
            <p className="text-muted-foreground">
              {tries < PIX_MAX_TRIES
                ? 'Assim que o banco confirmar o pagamento, seu acesso é liberado. Pode deixar esta página aberta.'
                : 'O Pix ainda não foi confirmado. Se você já pagou, o acesso é liberado automaticamente em alguns minutos.'}
            </p>
            {tries < PIX_MAX_TRIES && (
              <Loader2 className="h-6 w-6 text-primary animate-spin mx-auto" aria-label="Verificando" />
            )}
            <Button variant="outline" onClick={() => router.replace('/dashboard')} className="w-full">
              Ir para o painel
            </Button>
          </>
        )}

        {state === 'expired' && (
          <>
            <div className="w-24 h-24 rounded-full bg-yellow-50 flex items-center justify-center mx-auto">
              <XCircle className="h-14 w-14 text-yellow-500" />
            </div>
            <h1 className="text-2xl font-bold">O código Pix expirou</h1>
            <p className="text-muted-foreground">
              O pagamento não foi feito a tempo. Gere um novo código para tentar de novo.
            </p>
            <Button onClick={() => router.replace('/assinar')} className="w-full">
              Gerar novo Pix
            </Button>
          </>
        )}

        {state === 'error' && (
          <>
            <div className="w-24 h-24 rounded-full bg-yellow-50 flex items-center justify-center mx-auto">
              <XCircle className="h-14 w-14 text-yellow-500" />
            </div>
            <h1 className="text-3xl font-bold">Verificação pendente</h1>
            <p className="text-muted-foreground">
              Seu pagamento pode ter sido processado, mas a confirmação automática falhou.
              A assinatura será ativada em breve via webhook.
            </p>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => router.replace('/')} className="flex-1">
                Página inicial
              </Button>
              <Button onClick={() => router.replace('/dashboard')} className="flex-1">
                Ir para o painel
              </Button>
            </div>
          </>
        )}

      </div>
    </div>
  );
}
