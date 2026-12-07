'use client';

import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import { API } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Loader2, Settings, Wifi, WifiOff, Save, RefreshCw } from 'lucide-react';

interface EvolutionConfig {
  id: string;
  base_url: string;
  api_key: string;
  instance_name: string;
  is_active: boolean;
  min_interval_seconds: number;
  max_interval_seconds: number;
  max_per_minute: number;
  max_per_hour: number;
  max_per_day: number;
  max_retries: number;
  timeout_seconds: number;
}

export function ConfigPanel() {
  const [config, setConfig]       = useState<EvolutionConfig | null>(null);
  const [form,   setForm]         = useState<Partial<EvolutionConfig>>({});
  const [loading, setLoading]     = useState(true);
  const [saving,  setSaving]      = useState(false);
  const [checking, setChecking]   = useState(false);
  const [health,  setHealth]      = useState<'unknown' | 'ok' | 'error'>('unknown');

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(`${API}/whatsapp/config/`, { credentials: 'include' });
      const json = await res.json();
      const cfg  = Array.isArray(json) ? json[0] : json;
      if (cfg?.id) {
        setConfig(cfg);
        setForm(cfg);
      }
    } catch {
      toast.error('Erro ao carregar configuração');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchConfig(); }, [fetchConfig]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const url    = config ? `${API}/whatsapp/config/${config.id}/` : `${API}/whatsapp/config/`;
      const method = config ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method, credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error('Erro ao salvar');
      const updated = await res.json();
      setConfig(updated);
      setForm(updated);
      toast('Configuração salva');
      setHealth('unknown');
    } catch (err: unknown) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleHealthCheck = async () => {
    if (!config) return;
    setChecking(true);
    setHealth('unknown');
    try {
      // O backend testa a configuração ativa: GET /whatsapp/config/health/.
      const res = await fetch(`${API}/whatsapp/config/health/`, { credentials: 'include' });
      const json = await res.json().catch(() => ({}));
      setHealth(res.ok ? 'ok' : 'error');
      if (res.ok) toast('API conectada com sucesso');
      else        toast.error(`Falha na conexão com a Evolution API${json.error ? `: ${json.error}` : ''}`);
    } catch {
      setHealth('error');
      toast.error('Falha na conexão');
    } finally {
      setChecking(false);
    }
  };

  const field = (key: keyof EvolutionConfig, label: string, type = 'text', extra?: object) => (
    <div className="space-y-1.5">
      <Label htmlFor={key}>{label}</Label>
      <Input
        id={key}
        type={type}
        value={(form[key] as string | number) ?? ''}
        onChange={e => setForm(f => ({
          ...f,
          [key]: type === 'number' ? Number(e.target.value) : e.target.value,
        }))}
        {...extra}
      />
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10 border border-primary/20">
            <Settings className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="font-semibold text-base">Evolution API</h2>
            <p className="text-xs text-muted-foreground">Configuração da instância WhatsApp</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {health === 'ok'    && <Badge className="bg-green-500/10 text-green-600 border-0 gap-1"><Wifi className="h-3 w-3" />Conectado</Badge>}
          {health === 'error' && <Badge variant="destructive" className="gap-1"><WifiOff className="h-3 w-3" />Erro</Badge>}
          {config && (
            <Button variant="outline" size="sm" onClick={handleHealthCheck} disabled={checking} className="gap-2">
              {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Testar conexão
            </Button>
          )}
        </div>
      </div>

      <Separator />

      {/* Connection */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Conexão</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field('base_url',      'URL Base',          'url',    { placeholder: 'https://evolution.exemplo.com' })}
          {field('api_key',       'API Key',           'password', { placeholder: '••••••••••••••••' })}
          {field('instance_name', 'Nome da Instância', 'text',   { placeholder: 'nexusia' })}
        </div>
      </div>

      <Separator />

      {/* Rate Limits */}
      <div className="space-y-4">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Limites e Intervalos</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {field('min_interval_seconds', 'Intervalo mín. (seg)', 'number')}
          {field('max_interval_seconds', 'Intervalo máx. (seg)', 'number')}
          {field('max_per_minute',        'Máx por minuto',       'number')}
          {field('max_per_hour',          'Máx por hora',         'number')}
          {field('max_per_day',           'Máx por dia',          'number')}
          {field('timeout_seconds',       'Timeout (seg)',         'number')}
        </div>
      </div>

      <div className="flex gap-3 pt-2">
        <Button onClick={handleSave} disabled={saving} className="gap-2">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Salvar configuração
        </Button>
      </div>
    </div>
  );
}
