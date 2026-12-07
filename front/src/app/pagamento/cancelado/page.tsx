'use client';

import { useRouter } from 'next/navigation';
import { XCircle, ArrowLeft, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function PagamentoCanceladoPage() {
  const router = useRouter();
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <div className="max-w-md w-full text-center space-y-6">
        <div className="w-24 h-24 rounded-full bg-muted flex items-center justify-center mx-auto">
          <XCircle className="h-14 w-14 text-muted-foreground" />
        </div>
        <h1 className="text-3xl font-bold">Pagamento cancelado</h1>
        <p className="text-muted-foreground">
          Nenhuma cobrança foi realizada. Você pode assinar a qualquer momento.
        </p>
        <div className="flex gap-3">
          <Button variant="outline" onClick={() => router.replace('/')} className="flex-1 gap-2">
            <ArrowLeft className="h-4 w-4" />
            Início
          </Button>
          <Button onClick={() => router.replace('/assinar')} className="flex-1 gap-2">
            <CreditCard className="h-4 w-4" />
            Tentar novamente
          </Button>
        </div>
      </div>
    </div>
  );
}
