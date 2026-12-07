'use client';

import { useState } from 'react';
import { KeyRound, Loader2, LogOut, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { API } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

async function postJson(path: string, body?: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? 'Não foi possível concluir a operação.');
  return data;
}

function PasswordInput({
  id, label, value, onChange, autoComplete,
}: {
  id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          className="h-9 pr-9"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

/**
 * Card "Segurança" do perfil: troca de senha e encerrar todas as sessões.
 * Mesmas rotas usadas pelo app mobile.
 */
export function SecurityCard() {
  const { signOut } = useAuth();
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const tooShort = newPassword.length > 0 && newPassword.length < 6;
  const canSubmit = !!oldPassword && newPassword.length >= 6 && newPassword === confirmPassword && !saving;

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSaving(true);
    try {
      const data = await postJson('/accounts/change-password/', {
        old_password: oldPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      toast.success(
        data.other_sessions_closed > 0
          ? 'Senha alterada. As outras sessões foram encerradas.'
          : 'Senha alterada com sucesso.',
      );
      setOldPassword(''); setNewPassword(''); setConfirmPassword('');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLogoutAll = async () => {
    setLoggingOut(true);
    try {
      await postJson('/accounts/logout-all/');
      toast.success('Sessões encerradas em todos os dispositivos.');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoggingOut(false);
      setConfirmLogoutAll(false);
      await signOut();
    }
  };

  return (
    <Card className="border-border/60 shadow-sm">
      <CardContent className="pt-6 pb-6 px-6">
        <div className="flex items-center gap-2.5 mb-5">
          <div className="p-1.5 rounded-lg text-amber-600 bg-amber-500/10">
            <KeyRound className="h-3.5 w-3.5" />
          </div>
          <h3 className="text-sm font-semibold">Segurança</h3>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-3" aria-label="Trocar senha">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Trocar senha</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <PasswordInput id="old_password" label="Senha atual" value={oldPassword}
              onChange={setOldPassword} autoComplete="current-password" />
            <PasswordInput id="new_password" label="Nova senha" value={newPassword}
              onChange={setNewPassword} autoComplete="new-password" />
            <PasswordInput id="confirm_password" label="Confirmar nova senha" value={confirmPassword}
              onChange={setConfirmPassword} autoComplete="new-password" />
          </div>
          {(tooShort || mismatch) && (
            <p className="text-xs text-destructive" role="alert">
              {tooShort ? 'A nova senha deve ter no mínimo 6 caracteres.' : 'As senhas não coincidem.'}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={!canSubmit} className="gap-2">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
              Salvar nova senha
            </Button>
          </div>
        </form>

        <div className="mt-5 pt-5 border-t border-border/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Encerrar todas as sessões</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Sai deste e de todos os outros dispositivos conectados à sua conta.
            </p>
          </div>
          <Button variant="outline" size="sm" className="gap-2 shrink-0" onClick={() => setConfirmLogoutAll(true)}>
            <LogOut className="h-3.5 w-3.5" />
            Encerrar sessões
          </Button>
        </div>
      </CardContent>

      <AlertDialog open={confirmLogoutAll} onOpenChange={setConfirmLogoutAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Encerrar todas as sessões?</AlertDialogTitle>
            <AlertDialogDescription>
              Você será desconectado deste e de todos os outros dispositivos conectados à sua conta.
              Nos outros aparelhos, a saída pode levar até 1 hora.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={loggingOut}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleLogoutAll(); }}
              disabled={loggingOut}
            >
              {loggingOut && <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />}
              Encerrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
