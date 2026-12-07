'use client';

import { Suspense, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Brain, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';

import { API } from '@/lib/api';
import { resetTrialBannerDismissal } from '@/lib/trialBanner';
import { consumeReturnTo } from '@/lib/returnTo';

function CallbackHandler() {
  const router             = useRouter();
  const params             = useSearchParams();
  const { refreshProfile } = useAuth();
  const handled            = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const code  = params.get('code');
    const error = params.get('error');

    if (error || !code) {
      toast.error('Login cancelado', { description: 'O login com Google foi cancelado ou falhou.' });
      router.replace('/login');
      return;
    }

    const redirectUri = `${window.location.origin}/auth/callback`;

    fetch(`${API}/accounts/auth/google/callback/`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, redirect_uri: redirectUri }),
    })
      .then(async res => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.detail ?? 'Erro no login com Google');
        }
        return res.json();
      })
      .then(async (data) => {
        resetTrialBannerDismissal(); // novo login com Google: aviso do plano gratuito volta uma vez
        await refreshProfile();
        const adminRole = (data?.roles ?? []).includes('admin');
        router.replace(consumeReturnTo() ?? (adminRole ? '/dashboard' : '/meus-simulados'));
      })
      .catch(err => {
        toast.error('Erro no login', { description: err.message });
        router.replace('/login');
      });
  }, [params, refreshProfile, router]);

  return null;
}

export default function GoogleCallbackPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-xl">
          <Brain className="w-8 h-8 text-white" />
        </div>
        <div className="space-y-2">
          <div className="flex items-center gap-2 justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <p className="font-semibold text-lg">Autenticando com Google...</p>
          </div>
          <p className="text-sm text-muted-foreground">Aguarde, você será redirecionado em instantes.</p>
        </div>
      </div>
      <Suspense>
        <CallbackHandler />
      </Suspense>
    </div>
  );
}
