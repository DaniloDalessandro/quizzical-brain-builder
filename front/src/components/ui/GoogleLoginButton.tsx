'use client';

import { useGoogleLogin } from '@react-oauth/google';
import type { TokenResponse } from '@react-oauth/google';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Loader2, ArrowRight } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { API } from '@/lib/api';

/* Google "G" colorido - identidade visual obrigatória */
function GoogleIcon({ className = 'h-4 w-4 shrink-0' }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

interface Props {
  className?: string;
  label?: string;
}

export default function GoogleLoginButton({ className = '', label = 'Continuar com Google' }: Props) {
  const [loading, setLoading] = useState(false);
  const { refreshProfile }    = useAuth();
  const router                = useRouter();

  const handleSuccess = async (tokenResponse: Omit<TokenResponse, 'error' | 'error_description' | 'error_uri'>) => {
    setLoading(true);
    try {
      const res = await fetch(`${API}/accounts/auth/google/credential/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access_token: tokenResponse.access_token }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail ?? 'Erro no login com Google.');
      }

      const data = await res.json();
      await refreshProfile();
      const isAdmin = (data?.roles ?? []).includes('admin');
      router.push(isAdmin ? '/dashboard' : '/simulados');
    } catch (err: any) {
      toast.error('Erro no login com Google', {
        description: err.message || 'Não foi possível autenticar com o Google.',
      });
    } finally {
      setLoading(false);
    }
  };

  const login = useGoogleLogin({
    onSuccess: handleSuccess,
    onError: () => {
      toast.error('Login cancelado', { description: 'O login com Google foi cancelado ou falhou.' });
    },
    scope: 'openid email profile',
  });

  return (
    <button
      type="button"
      disabled={loading}
      onClick={() => login()}
      className={[
        'group relative flex items-center justify-center gap-2.5',
        'h-12 px-5 rounded-xl',
        'text-sm font-semibold',
        'border border-border/80 text-foreground bg-background',
        'hover:bg-muted/50 hover:border-primary/30',
        'transition-all duration-200',
        'disabled:opacity-60 disabled:cursor-not-allowed',
        'select-none',
        className,
      ].join(' ')}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0 text-primary" />
      ) : (
        <GoogleIcon />
      )}
      <span>{loading ? 'Entrando...' : label}</span>
      {!loading && <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />}
    </button>
  );
}
