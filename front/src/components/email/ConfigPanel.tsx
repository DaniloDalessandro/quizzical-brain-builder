'use client';

import { useState, useEffect, useCallback } from 'react';
import { API } from '@/lib/api';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Settings2, Plus, CheckCircle2, XCircle, Loader2, Pencil, Trash2,
  TestTube, Eye, EyeOff, RefreshCw,
} from 'lucide-react';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter,
} from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';


interface Provider {
  id: string; name: string; provider_type: string; provider_type_label: string;
  is_active: boolean;
  smtp_host: string; smtp_port: number; smtp_use_tls: boolean;
  smtp_username: string; smtp_password_display: string;
  api_key_display: string; api_region: string; webhook_secret: string;
  from_email: string; from_name: string; reply_to: string;
  max_per_minute: number; max_per_day: number;
  last_tested_at: string | null; last_test_ok: boolean | null; last_test_error: string;
}

const PROVIDER_TYPES = [
  { value: 'smtp',       label: 'SMTP' },
  { value: 'resend',     label: 'Resend' },
  { value: 'sendgrid',   label: 'SendGrid' },
  { value: 'mailgun',    label: 'Mailgun' },
  { value: 'amazon_ses', label: 'Amazon SES' },
];

const EMPTY: Record<string, unknown> = {
  name: '', provider_type: 'smtp', is_active: false,
  smtp_host: 'smtp.hostinger.com', smtp_port: 587, smtp_use_tls: true,
  smtp_username: 'support@nexusimulator.com', smtp_password: '',
  api_key: '', api_region: 'us-east-1', webhook_secret: '',
  from_email: 'support@nexusimulator.com', from_name: 'NexusIA', reply_to: '',
  max_per_minute: 60, max_per_day: 5000,
};

export function ConfigPanel() {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading]     = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing]     = useState<Record<string, unknown>>(EMPTY);
  const [saving, setSaving]       = useState(false);
  const [testing, setTesting]     = useState<string | null>(null);
  const [showPwd, setShowPwd]     = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API}/emails/providers/`, { credentials: 'include' });
      if (!r.ok) throw new Error();
      setProviders(await r.json());
    } catch {
      toast.error('Erro ao carregar providers');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const openNew  = () => { setEditing({ ...EMPTY }); setSheetOpen(true); };
  const openEdit = (p: Provider) => {
    setEditing({
      ...p,
      smtp_password: '',  // não reenvia a senha mascarada
      api_key: '',        // não reenvia
    });
    setSheetOpen(true);
  };

  const save = async () => {
    if (!editing.name) { toast.error('Nome é obrigatório'); return; }
    setSaving(true);
    try {
      const isNew = !editing.id;
      const url = isNew ? `${API}/emails/providers/` : `${API}/emails/providers/${editing.id}/`;
      // Não enviar campos de display (mascarados)
      const { smtp_password_display: _, api_key_display: __, ...payload } = editing as Record<string, unknown>;
      // Só enviar senha se preenchida
      if (!payload.smtp_password) delete payload.smtp_password;
      if (!payload.api_key) delete payload.api_key;
      const r = await fetch(url, {
        method: isNew ? 'POST' : 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw new Error();
      toast(isNew ? 'Provider criado!' : 'Provider atualizado!');
      setSheetOpen(false);
      load();
    } catch {
      toast.error('Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  const del = async (p: Provider) => {
    if (p.is_active) { toast.error('Desative o provider antes de excluir'); return; }
    if (!confirm(`Excluir "${p.name}"?`)) return;
    try {
      await fetch(`${API}/emails/providers/${p.id}/`, { method: 'DELETE', credentials: 'include' });
      toast('Provider removido');
      load();
    } catch {
      toast.error('Erro ao excluir');
    }
  };

  const test = async (p: Provider) => {
    setTesting(p.id);
    try {
      const r = await fetch(`${API}/emails/providers/${p.id}/test/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      const data = await r.json();
      if (r.ok) {
        toast(`✅ Conexão OK (${data.duration_ms}ms)`);
      } else {
        toast.error(`❌ Falha: ${data.detail}`);
      }
      load();
    } finally {
      setTesting(null);
    }
  };

  const sendTest = async () => {
    try {
      const r = await fetch(`${API}/emails/test/`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: editing.from_email || 'support@nexusimulator.com', template_slug: 'boas_vindas' }),
      });
      const data = await r.json();
      r.ok ? toast(data.detail) : toast.error(data.detail);
    } catch {
      toast.error('Erro ao enviar teste');
    }
  };

  const field = (k: string, v: unknown) => setEditing(e => ({ ...e, [k]: v }));

  return (
    <div className="flex flex-col h-full gap-4 overflow-auto pb-4">
      <div className="flex items-center justify-between shrink-0">
        <div>
          <h2 className="text-base font-semibold">Configurações de E-mail</h2>
          <p className="text-sm text-muted-foreground">Gerencie providers e remetente padrão</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load}><RefreshCw className="h-4 w-4" /></Button>
          <Button size="sm" className="gap-2" onClick={openNew}><Plus className="h-4 w-4" />Novo provider</Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">{[...Array(2)].map((_, i) => <Skeleton key={i} className="h-32 w-full" />)}</div>
      ) : providers.length === 0 ? (
        <Card className="flex flex-col items-center justify-center py-16 gap-3">
          <Settings2 className="h-10 w-10 text-muted-foreground opacity-30" />
          <p className="text-sm text-muted-foreground">Nenhum provider configurado</p>
          <Button variant="outline" size="sm" onClick={openNew}>Configurar provider SMTP</Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {providers.map(p => (
            <Card key={p.id} className={p.is_active ? 'border-primary/50 shadow-sm' : ''}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      {p.name}
                      {p.is_active && <Badge className="text-xs bg-green-500 hover:bg-green-600">Ativo</Badge>}
                    </CardTitle>
                    <CardDescription className="mt-1">{p.provider_type_label} · {p.from_name} &lt;{p.from_email}&gt;</CardDescription>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => test(p)} disabled={testing === p.id} className="gap-2">
                      {testing === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <TestTube className="h-4 w-4" />}
                      Testar
                    </Button>
                    <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => openEdit(p)}><Pencil className="h-4 w-4" /></Button>
                    <Button variant="outline" size="icon" className="h-9 w-9 text-red-500" onClick={() => del(p)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {p.provider_type === 'smtp' && (
                    <>
                      <div className="text-muted-foreground">Host</div><div className="font-medium">{p.smtp_host}:{p.smtp_port}</div>
                      <div className="text-muted-foreground">Usuário</div><div className="font-medium">{p.smtp_username}</div>
                    </>
                  )}
                  <div className="text-muted-foreground">Limite/min</div><div className="font-medium">{p.max_per_minute}</div>
                  <div className="text-muted-foreground">Limite/dia</div><div className="font-medium">{p.max_per_day}</div>
                </div>
                {p.last_tested_at && (
                  <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    {p.last_test_ok
                      ? <CheckCircle2 className="h-3 w-3 text-green-500" />
                      : <XCircle className="h-3 w-3 text-red-500" />}
                    Último teste: {new Date(p.last_tested_at).toLocaleString('pt-BR')}
                    {p.last_test_error && <span className="text-red-500">Erro: {p.last_test_error}</span>}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="p-0 flex flex-col sm:max-w-[540px] w-full">
          <SheetHeader className="p-6 pb-4 border-b shrink-0">
            <SheetTitle>{editing.id ? 'Editar provider' : 'Novo provider'}</SheetTitle>
          </SheetHeader>
          <ScrollArea className="flex-1 min-h-0">
            <div className="p-6 space-y-4">
              <div className="space-y-1"><Label>Nome *</Label><Input value={editing.name as string ?? ''} onChange={e => field('name', e.target.value)} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Provider</Label>
                  <Select value={editing.provider_type as string} onValueChange={v => field('provider_type', v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{PROVIDER_TYPES.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="flex items-end gap-2">
                  <div className="space-y-1 flex-1"><Label>Ativo</Label>
                    <div className="flex items-center gap-2 h-10">
                      <Switch checked={!!editing.is_active} onCheckedChange={v => field('is_active', v)} />
                      <span className="text-sm">{editing.is_active ? 'Sim' : 'Não'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {editing.provider_type === 'smtp' && (
                <div className="rounded-lg border p-4 space-y-3">
                  <p className="text-sm font-medium">SMTP</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1"><Label>Host</Label><Input value={editing.smtp_host as string ?? ''} onChange={e => field('smtp_host', e.target.value)} /></div>
                    <div className="space-y-1"><Label>Porta</Label><Input type="number" value={editing.smtp_port as number ?? 587} onChange={e => field('smtp_port', parseInt(e.target.value))} /></div>
                    <div className="space-y-1"><Label>Usuário</Label><Input value={editing.smtp_username as string ?? ''} onChange={e => field('smtp_username', e.target.value)} /></div>
                    <div className="space-y-1">
                      <Label>Senha</Label>
                      <div className="relative">
                        <Input type={showPwd ? 'text' : 'password'} value={editing.smtp_password as string ?? ''} onChange={e => field('smtp_password', e.target.value)} placeholder={editing.id ? '(manter atual)' : ''} />
                        <button type="button" onClick={() => setShowPwd(!showPwd)} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground">{showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                      </div>
                    </div>
                    <div className="col-span-2 flex items-center gap-2">
                      <Switch checked={!!editing.smtp_use_tls} onCheckedChange={v => field('smtp_use_tls', v)} />
                      <Label>Usar TLS (STARTTLS)</Label>
                    </div>
                  </div>
                </div>
              )}

              {editing.provider_type !== 'smtp' && (
                <div className="rounded-lg border p-4 space-y-3">
                  <p className="text-sm font-medium">API</p>
                  <div className="space-y-1">
                    <Label>API Key</Label>
                    <Input type={showPwd ? 'text' : 'password'} value={editing.api_key as string ?? ''} onChange={e => field('api_key', e.target.value)} placeholder={editing.id ? '(manter atual)' : ''} />
                  </div>
                </div>
              )}

              <div className="rounded-lg border p-4 space-y-3">
                <p className="text-sm font-medium">Remetente</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1"><Label>E-mail</Label><Input value={editing.from_email as string ?? ''} onChange={e => field('from_email', e.target.value)} /></div>
                  <div className="space-y-1"><Label>Nome</Label><Input value={editing.from_name as string ?? ''} onChange={e => field('from_name', e.target.value)} /></div>
                  <div className="col-span-2 space-y-1"><Label>Reply-To</Label><Input value={editing.reply_to as string ?? ''} onChange={e => field('reply_to', e.target.value)} /></div>
                </div>
              </div>

              <div className="rounded-lg border p-4 space-y-3">
                <p className="text-sm font-medium">Limites</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1"><Label>Por minuto</Label><Input type="number" value={editing.max_per_minute as number ?? 60} onChange={e => field('max_per_minute', parseInt(e.target.value))} /></div>
                  <div className="space-y-1"><Label>Por dia</Label><Input type="number" value={editing.max_per_day as number ?? 5000} onChange={e => field('max_per_day', parseInt(e.target.value))} /></div>
                </div>
              </div>
            </div>
          </ScrollArea>
          <SheetFooter className="p-6 pt-4 border-t shrink-0 flex gap-2">
            <Button variant="outline" onClick={() => setSheetOpen(false)}>Cancelar</Button>
            <Button variant="outline" onClick={sendTest} className="gap-2"><TestTube className="h-4 w-4" />Enviar teste</Button>
            <Button onClick={save} disabled={saving}>{saving ? 'Salvando...' : 'Salvar'}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
