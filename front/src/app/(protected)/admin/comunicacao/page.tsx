'use client';

import { useState, useEffect } from 'react';
import Layout from '@/components/layout/Layout';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { cn } from '@/lib/utils';
import {
  Megaphone, MessageSquareMore, Mail,
  Send, FileText, History, Settings,
  List, Plus,
} from 'lucide-react';

// Painéis de Avisos
import { AvisosComporPanel } from '@/components/avisos/AvisosComporPanel';
import { AvisosListaPanel }  from '@/components/avisos/AvisosListaPanel';

// Painéis de WhatsApp
import { SendPanel }         from '@/components/whatsapp/SendPanel';
import { TemplatesPanel }    from '@/components/whatsapp/TemplatesPanel';
import { HistoryPanel }      from '@/components/whatsapp/HistoryPanel';
import { ConfigPanel }       from '@/components/whatsapp/ConfigPanel';

// Painéis de Email
import { EmailSendPanel }    from '@/components/email/EmailSendPanel';
import { TemplatesPanel  as EmailTemplatesPanel }   from '@/components/email/TemplatesPanel';
import { HistoricoPanel }    from '@/components/email/HistoricoPanel';
import { ConfigPanel  as EmailConfigPanel }         from '@/components/email/ConfigPanel';

// ─── Sub-tabs ─────────────────────────────────────────────────────────────────

const AVISOS_TABS = [
  { value: 'criar',     label: 'Criar',     icon: Plus },
  { value: 'gerenciar', label: 'Gerenciar', icon: List },
] as const;

const WA_TABS = [
  { value: 'enviar',     label: 'Enviar',     icon: Send     },
  { value: 'templates',  label: 'Templates',  icon: FileText },
  { value: 'historico',  label: 'Gerenciar',  icon: History  },
  { value: 'config',     label: 'Config',     icon: Settings },
] as const;

const EMAIL_TABS = [
  { value: 'enviar',     label: 'Enviar',     icon: Send      },
  { value: 'templates',  label: 'Templates',  icon: FileText  },
  { value: 'historico',  label: 'Gerenciar',  icon: History   },
  { value: 'config',     label: 'Config',     icon: Settings  },
] as const;

type AvisosTab  = typeof AVISOS_TABS[number]['value'];
type WaTab     = typeof WA_TABS[number]['value'];
type EmailTab  = typeof EMAIL_TABS[number]['value'];


// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ComunicacaoPage() {
  const [mainTab,    setMainTab]    = useState<'avisos' | 'whatsapp' | 'email'>('avisos');
  const [avisosTab,  setAvisosTab]  = useState<AvisosTab>('criar');
  const [waTab,      setWaTab]      = useState<WaTab>('enviar');
  const [emailTab,   setEmailTab]   = useState<EmailTab>('enviar');

  useEffect(() => { document.title = 'NexusIA | Comunicação'; }, []);

  const SubTabs = ({ tabs, active, onChange }: {
    tabs: readonly { value: string; label: string; icon: React.ElementType }[];
    active: string;
    onChange: (v: string) => void;
  }) => (
    <div className="flex gap-1 overflow-x-auto pb-2 mb-3 border-b shrink-0">
      {tabs.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          className={cn(
            'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors',
            active === value
              ? 'bg-primary/10 text-primary border border-primary/20'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/40',
          )}
        >
          <Icon className="h-4 w-4" />
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <AdminGuard>
      <Layout>
        <div className="min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] flex flex-col overflow-auto lg:overflow-hidden">

          {/* Page Header */}
          <div className="container pt-6 pb-0 shrink-0">
            <div className="flex items-center gap-3.5">
              <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 shrink-0">
                <MessageSquareMore className="h-8 w-8 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight leading-tight">Comunicação</h1>
                <p className="text-sm text-muted-foreground leading-none mt-0.5">
                  Gerencie avisos, WhatsApp e e-mails do sistema
                </p>
              </div>
            </div>
          </div>

          {/* Main Tabs */}
          <Tabs
            value={mainTab}
            onValueChange={v => setMainTab(v as typeof mainTab)}
            className="flex-1 min-h-0 flex flex-col overflow-hidden container pb-4"
          >
            <div className="shrink-0 pt-4">
              <TabsList className="h-10">
                <TabsTrigger value="avisos"    className="gap-2 px-4"><Megaphone         className="h-4 w-4" />Avisos</TabsTrigger>
                <TabsTrigger value="whatsapp"  className="gap-2 px-4"><MessageSquareMore className="h-4 w-4" />WhatsApp</TabsTrigger>
                <TabsTrigger value="email"     className="gap-2 px-4"><Mail              className="h-4 w-4" />E-mail</TabsTrigger>
              </TabsList>
            </div>

            {/* ── Avisos Tab ─────────────────────────────────────────────────── */}
            <TabsContent value="avisos" className="flex-1 min-h-0 mt-4 data-[state=active]:flex flex-col overflow-hidden">
              <SubTabs tabs={AVISOS_TABS} active={avisosTab} onChange={v => setAvisosTab(v as AvisosTab)} />
              <div className="flex-1 min-h-0 overflow-hidden">
                {avisosTab === 'criar'     && <AvisosComporPanel onCreated={() => setAvisosTab('gerenciar')} />}
                {avisosTab === 'gerenciar' && <AvisosListaPanel />}
              </div>
            </TabsContent>

            {/* ── WhatsApp Tab ───────────────────────────────────────────────── */}
            <TabsContent value="whatsapp" className="flex-1 min-h-0 mt-4 data-[state=active]:flex flex-col overflow-hidden">
              <SubTabs tabs={WA_TABS} active={waTab} onChange={v => setWaTab(v as WaTab)} />
              <div className="flex-1 min-h-0 overflow-hidden">
                {waTab === 'enviar'     && <SendPanel />}
                {waTab === 'templates'  && <TemplatesPanel />}
                {waTab === 'historico'  && <HistoryPanel />}
                {waTab === 'config'     && <ConfigPanel />}
              </div>
            </TabsContent>

            {/* ── Email Tab ──────────────────────────────────────────────────── */}
            <TabsContent value="email" className="flex-1 min-h-0 mt-4 data-[state=active]:flex flex-col overflow-hidden">
              <SubTabs tabs={EMAIL_TABS} active={emailTab} onChange={v => setEmailTab(v as EmailTab)} />
              <div className="flex-1 min-h-0 overflow-hidden overflow-y-auto">
                {emailTab === 'enviar'     && <EmailSendPanel />}
                {emailTab === 'templates'  && <EmailTemplatesPanel />}
                {emailTab === 'historico'  && <HistoricoPanel />}
                {emailTab === 'config'     && <EmailConfigPanel />}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </Layout>
    </AdminGuard>
  );
}
