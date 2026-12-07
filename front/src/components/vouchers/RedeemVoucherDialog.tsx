'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Gem, Loader2, Ticket } from 'lucide-react';
import { API } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const CODE_LEN = 12;

/** Mantém letras/números, em maiúsculas, e formata ABCD-EFGH-JKMN enquanto digita. */
function formatCode(value: string): string {
  const chars = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, CODE_LEN);
  return chars.match(/.{1,4}/g)?.join('-') ?? '';
}

interface RedeemVoucherDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Janela "Inserir voucher": só faz sentido para quem está no plano gratuito. */
export function RedeemVoucherDialog({ open, onOpenChange }: RedeemVoucherDialogProps) {
  const { refreshProfile } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Limpa ao FECHAR (limpar ao abrir apagava o que a pessoa já tinha começado a digitar/colar)
  const handleOpenChange = (next: boolean) => {
    if (!next) { setCode(''); setError(''); }
    onOpenChange(next);
  };

  const complete = code.replace(/-/g, '').length === CODE_LEN;

  const handleRedeem = async () => {
    if (!complete || loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API}/accounts/vouchers/redeem/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(res.status === 429
          ? 'Muitas tentativas. Aguarde um minuto e tente de novo.'
          : (data.detail ?? 'Não foi possível aplicar o voucher.'));
        return;
      }
      const until = data.ends_at ? new Date(data.ends_at).toLocaleDateString('pt-BR') : null;
      toast.success('Voucher aplicado! Seu Premium está ativo.', {
        description: until ? `Válido até ${until}.` : undefined,
      });
      handleOpenChange(false);
      await refreshProfile();
    } catch {
      setError('Erro de conexão. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <div className="mx-auto mb-1 w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
            <Ticket className="h-6 w-6 text-primary" />
          </div>
          <DialogTitle className="text-center">Inserir voucher</DialogTitle>
          <DialogDescription className="text-center">
            Digite o código para liberar o Premium. Cada voucher vale uma única vez.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Input
            autoFocus
            value={code}
            onChange={e => { setCode(formatCode(e.target.value)); setError(''); }}
            onKeyDown={e => { if (e.key === 'Enter') handleRedeem(); }}
            placeholder="XXXX-XXXX-XXXX"
            autoComplete="off"
            spellCheck={false}
            aria-label="Código do voucher"
            aria-invalid={!!error}
            className="h-12 text-center font-mono text-lg font-bold tracking-[0.15em] uppercase"
          />
          {error && <p className="text-sm text-destructive text-center" role="alert">{error}</p>}
        </div>

        <DialogFooter className="sm:justify-center">
          <Button onClick={handleRedeem} disabled={!complete || loading} className="w-full gap-2">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gem className="h-4 w-4" />}
            Aplicar voucher
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
