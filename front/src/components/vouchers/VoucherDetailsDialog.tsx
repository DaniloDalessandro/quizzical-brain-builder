'use client';

import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { UserRound } from 'lucide-react';

export interface VoucherDetails {
  code: string;
  duration_display: string;
  note: string;
  status: 'active' | 'used' | 'revoked';
  status_display: string;
  used_by_name: string | null;
  used_by_email: string | null;
  used_at: string | null;
  premium_ends_at: string | null;
  premium_active: boolean;
  revoked_at: string | null;
  revoked_by_name: string | null;
  created_at: string;
  created_by_name: string | null;
}

interface VoucherDetailsDialogProps {
  voucher: VoucherDetails | null;
  statusClassName?: string;
  onClose: () => void;
}

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm break-words">{children}</dd>
    </div>
  );
}

/** Mostra quem usou o voucher, desde quando e até quando vale o Premium liberado. */
export function VoucherDetailsDialog({ voucher, statusClassName, onClose }: VoucherDetailsDialogProps) {
  return (
    <Dialog open={!!voucher} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg">
        {voucher && (
          <>
            <DialogHeader>
              <DialogTitle className="flex flex-wrap items-center gap-2">
                <span className="font-mono tracking-wide">{voucher.code}</span>
                <Badge variant="outline" className={statusClassName}>{voucher.status_display}</Badge>
              </DialogTitle>
              <DialogDescription className="text-left">
                Voucher de uso único que libera {voucher.duration_display} de Premium.
              </DialogDescription>
            </DialogHeader>

            <section className="rounded-lg border p-4 space-y-4">
              <h3 className="text-sm font-semibold">
                {voucher.used_at && !voucher.premium_active ? 'Quem usou' : 'Quem está usando'}
              </h3>
              {voucher.used_at ? (
                <>
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-full bg-primary/10 shrink-0">
                      <UserRound className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium break-words">
                        {voucher.used_by_name ?? 'Conta não encontrada'}
                      </p>
                      {voucher.used_by_email && voucher.used_by_email !== voucher.used_by_name && (
                        <p className="text-sm text-muted-foreground break-all">{voucher.used_by_email}</p>
                      )}
                    </div>
                  </div>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Usado em">{fmtDateTime(voucher.used_at)}</Field>
                    {voucher.premium_ends_at && (
                      <Field label={voucher.premium_active ? 'Premium até' : 'Premium encerrado em'}>
                        {fmtDateTime(voucher.premium_ends_at)}
                      </Field>
                    )}
                    <Field label="Situação do Premium">
                      {voucher.premium_active ? 'Ativo' : 'Encerrado'}
                    </Field>
                  </dl>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {voucher.status === 'revoked'
                    ? 'Ninguém usou este voucher antes de ele ser revogado.'
                    : 'Ninguém usou este voucher ainda.'}
                </p>
              )}
            </section>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-1">
              <Field label="Gerado em">{fmtDateTime(voucher.created_at)}</Field>
              <Field label="Gerado por">{voucher.created_by_name ?? '-'}</Field>
              {voucher.revoked_at && (
                <>
                  <Field label="Revogado em">{fmtDateTime(voucher.revoked_at)}</Field>
                  <Field label="Revogado por">{voucher.revoked_by_name ?? '-'}</Field>
                </>
              )}
              {voucher.note && <Field label="Observação">{voucher.note}</Field>}
            </dl>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
