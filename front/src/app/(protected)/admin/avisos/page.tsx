'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AvisosRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace('/admin/comunicacao'); }, [router]);
  return null;
}
