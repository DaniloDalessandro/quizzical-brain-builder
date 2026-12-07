'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { AppLoader } from '@/components/loading/AppLoader';
import { saveReturnTo } from '@/lib/returnTo';

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      // ex.: QR code do quiz aberto sem login → volta para ele depois de entrar
      saveReturnTo(window.location.pathname + window.location.search);
      router.replace('/login');
    }
  }, [user, loading, router]);

  /* Show branded book loader instead of blank screen */
  if (loading || !user) return <AppLoader />;

  return <>{children}</>;
}
