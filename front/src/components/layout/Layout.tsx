'use client';

import { ReactNode } from 'react';
import Link from 'next/link';
import Navbar from './Navbar';
import { TrialBanner } from './TrialBanner';
import { PixExpiryBanner } from './PixExpiryBanner';
import { GlobalNoticeModal } from '@/components/notices/GlobalNoticeModal';
import {
  Brain, Mail, Shield, BookOpen, Users, BarChart2, Trophy,
  Sparkles, GraduationCap, Instagram,
  ChevronRight, Lock,
} from 'lucide-react';

interface LayoutProps {
  children: ReactNode;
  showFooter?: boolean;
  hideNav?: boolean;
}

// Versao exibida no rodape: so front/package.json (via next.config.mjs), sem o SHA do build.
const APP_VERSION = process.env.NEXT_PUBLIC_APP_SEMVER ?? '';

export default function Layout({ children, showFooter = false, hideNav = false }: LayoutProps) {
  return (
    <div className={showFooter ? 'min-h-screen flex flex-col bg-background' : 'h-screen flex flex-col bg-background'}>
      {!hideNav && <Navbar />}
      {!hideNav && <TrialBanner />}
      {!hideNav && <PixExpiryBanner />}
      <GlobalNoticeModal />
      <main className={showFooter ? 'flex-1' : 'flex-1 min-h-0 overflow-y-auto'}>
        {children}
      </main>
      {showFooter ? <SiteFooter /> : <AppVersionBar />}
    </div>
  );
}

function AppVersionBar() {
  const year = new Date().getFullYear();
  return (
    <div className="shrink-0 border-t border-border/30 bg-muted/10 pt-3 pb-1.5 px-4 lg:px-6">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] text-muted-foreground/40 select-none">
          © {year} NexusIA. Todos os direitos reservados.
        </span>
        <span className="text-[10px] text-muted-foreground/50 select-none tabular-nums font-medium">
          v{APP_VERSION}
        </span>
      </div>
    </div>
  );
}

function SiteFooter() {
  const year = new Date().getFullYear();

  const navColumns = [
    {
      title: 'Plataforma',
      links: [
        { href: '/#funcionalidades', label: 'Funcionalidades',    icon: Sparkles      },
        { href: '/#como-funciona',   label: 'Como funciona',      icon: BookOpen      },
        { href: '/#beneficios',      label: 'Benefícios',         icon: Trophy        },
        { href: '/#planos',          label: 'Planos',             icon: BarChart2     },
        { href: '/#faq',             label: 'Perguntas frequentes', icon: GraduationCap },
      ],
    },
    {
      title: 'Acesso',
      links: [
        { href: '/login',    label: 'Entrar na conta',    icon: Shield    },
        { href: '/',         label: 'Criar conta grátis', icon: Users     },
        { href: '/simulados', label: 'Simulados',         icon: BookOpen  },
        { href: '/meus-quizzes', label: 'Quizzes ao vivo', icon: Sparkles },
      ],
    },
  ];

  const socials = [
    { href: 'https://instagram.com/tecnologialumina', label: 'Instagram', icon: Instagram },
  ];

  return (
    <footer className="border-t border-border/50 bg-muted/10 relative overflow-hidden">
      <div className="absolute -top-24 -left-24 w-64 h-64 bg-primary/5 rounded-full blur-[80px] pointer-events-none" />
      <div className="absolute -bottom-24 -right-24 w-64 h-64 bg-accent/5 rounded-full blur-[80px] pointer-events-none" />

      <div className="container relative py-14 sm:py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-8">

          {/* Brand */}
          <div className="sm:col-span-2 lg:col-span-1 space-y-5">
            <Link href="/" className="flex items-center gap-2.5 group w-fit">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-sm group-hover:shadow-md transition-all group-hover:scale-105">
                <Brain className="w-4 h-4 text-primary-foreground" />
              </div>
              <span className="font-black text-lg bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
                NexusIA
              </span>
            </Link>

            <p className="text-sm text-muted-foreground leading-relaxed max-w-[240px]">
              Plataforma de estudos com simulados personalizados e quizzes interativos ao vivo, potencializada por inteligência artificial.
            </p>

            <a
              href="mailto:support@nexusimulator.com"
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors group"
            >
              <Mail className="h-3.5 w-3.5 shrink-0 group-hover:text-primary transition-colors" />
              support@nexusimulator.com
            </a>

            <div className="flex items-center gap-2 pt-1">
              {socials.map(({ href, label, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="w-8 h-8 rounded-lg border border-border/50 bg-muted/30 flex items-center justify-center text-muted-foreground hover:text-primary hover:border-primary/30 hover:bg-primary/5 transition-all"
                >
                  <Icon className="h-3.5 w-3.5" />
                </a>
              ))}
            </div>
          </div>

          {/* Nav columns */}
          {navColumns.map((col) => (
            <div key={col.title} className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground/60">
                {col.title}
              </p>
              <ul className="space-y-2">
                {col.links.map(({ href, label, icon: Icon }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      className="group flex items-center gap-2 text-sm text-muted-foreground hover:text-primary transition-colors"
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity" />
                      <span>{label}</span>
                      <ChevronRight className="h-3 w-3 ml-auto opacity-0 -translate-x-1 group-hover:opacity-60 group-hover:translate-x-0 transition-all" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Trust block */}
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-foreground/60">
              Plano gratuito
            </p>
            <ul className="space-y-3">
              {[
                { value: '∞',    label: 'quizzes gratuitos'        },
                { value: 'Ao vivo', label: 'com ranking em tempo real' },
                { value: 'R$ 0', label: 'para começar'              },
              ].map(({ value, label }) => (
                <li key={label} className="flex items-baseline gap-2">
                  <span className="text-sm font-bold text-primary tabular-nums">{value}</span>
                  <span className="text-xs text-muted-foreground">{label}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-border/40 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-xs text-muted-foreground order-2 sm:order-1">
            © {year} NexusIA. Todos os direitos reservados.
          </p>
          <div className="flex items-center gap-4 order-1 sm:order-2">
            <Link href="/privacidade" className="text-xs text-muted-foreground hover:text-primary transition-colors">
              Política de Privacidade
            </Link>
            <span className="text-border">·</span>
            <Link href="/termos" className="text-xs text-muted-foreground hover:text-primary transition-colors">
              Termos de Uso
            </Link>
            <span className="text-border">·</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="h-3 w-3" />
              Dados protegidos
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
