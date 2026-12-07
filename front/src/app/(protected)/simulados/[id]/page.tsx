'use client';

import { useEffect } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';

export default function SimuladoRedirect() {
  const router       = useRouter();
  const { id }       = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const code         = searchParams.get('code');

  useEffect(() => {
    const dest = code
      ? `/simulados/${id}/participar?code=${code}`
      : `/simulados/${id}/participar`;
    router.replace(dest);
  }, [id, code, router]);

  return null;
}
