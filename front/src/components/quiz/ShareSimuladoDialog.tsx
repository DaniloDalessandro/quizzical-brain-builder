'use client';

import { useState, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Check, Copy, Share2, ChevronDown, ChevronUp, Link2 } from 'lucide-react';
import type { QuizMenuData } from './QuizActionsMenu';

/* ─── Brand SVG Icons ──────────────────────────────────────────────────────── */

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}

function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
    </svg>
  );
}

function XIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.746l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function DiscordIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function TeamsIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M20.625 5.888A3.375 3.375 0 1 0 17.25 9.01h.1a5.87 5.87 0 0 1 3.275 5.25V17.5a.5.5 0 0 1-.5.5H17v-2.75a3.75 3.75 0 0 0-3.75-3.75h-4.5A3.75 3.75 0 0 0 5 15.25V18a.5.5 0 0 1-.5.5H1.5a.5.5 0 0 1-.5-.5v-3.24A5.88 5.88 0 0 1 4.39 9.02a3.375 3.375 0 1 0-2.014.525A7.38 7.38 0 0 0 0 14.76V18a2 2 0 0 0 2 2h2.5a2 2 0 0 0 2-2v-2.75a1.75 1.75 0 0 1 1.75-1.75h4.5a1.75 1.75 0 0 1 1.75 1.75V18a2 2 0 0 0 2 2H19a2 2 0 0 0 2-2v-3.24a7.38 7.38 0 0 0-2.375-5.872zM3.375 7.5a1.875 1.875 0 1 1 0-3.75 1.875 1.875 0 0 1 0 3.75zm17.25 0a1.875 1.875 0 1 1 0-3.75 1.875 1.875 0 0 1 0 3.75zM12 11.25a3.375 3.375 0 1 1 0-6.75 3.375 3.375 0 0 1 0 6.75zm0-5.25a1.875 1.875 0 1 0 0 3.75A1.875 1.875 0 0 0 12 6zM7.5 19.5v-4.25a4.5 4.5 0 0 1 9 0V19.5a.5.5 0 0 1-.5.5h-8a.5.5 0 0 1-.5-.5z" />
    </svg>
  );
}

/* ─── Helpers ──────────────────────────────────────────────────────────────── */

function buildShareUrl(quizId: string): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/simulados/${quizId}/informacoes`;
}

function buildMessage(quiz: QuizMenuData, url: string): string {
  const q = quiz.question_count ? `${quiz.question_count} questões` : 'várias questões';
  const cargo = (quiz.cargo ?? '').trim();
  const nature = (quiz.nature_name ?? '').toLowerCase();

  if (cargo || nature.includes('concurso')) {
    return (
      `🚀 Está se preparando para concursos?\n\n` +
      `Encontrei este simulado no NEXUSAI que pode ajudar bastante na sua preparação.\n\n` +
      `🎯 ${quiz.title}\n` +
      `📊 ${q} para testar seus conhecimentos.\n\n` +
      `👉 Participe agora:\n${url}`
    );
  }

  if (nature.includes('certif')) {
    return (
      `📚 Quer testar seus conhecimentos?\n\n` +
      `Participe deste simulado criado no NEXUSAI e descubra seu nível de preparação.\n\n` +
      `🎯 ${quiz.title}\n` +
      `📊 ${q}.\n\n` +
      `👉 ${url}`
    );
  }

  if (nature.includes('corporat') || nature.includes('treina') || nature.includes('empresa')) {
    return (
      `🚀 Participe deste desafio criado no NEXUSAI e avalie seus conhecimentos de forma rápida e inteligente.\n\n` +
      `🎯 ${quiz.title}\n` +
      `📊 ${q}.\n\n` +
      `👉 ${url}`
    );
  }

  return (
    `🚀 Acabei de encontrar um excelente simulado no NEXUSAI!\n\n` +
    `📚 Teste seus conhecimentos, acompanhe sua evolução e receba análises inteligentes geradas por IA para acelerar seu aprendizado.\n\n` +
    `🎯 Simulado: ${quiz.title}\n` +
    `📊 ${q} para desafiar seus conhecimentos.\n\n` +
    `👉 Participe agora:\n${url}`
  );
}

/* ─── Platform button ──────────────────────────────────────────────────────── */

interface Platform {
  id: string;
  label: string;
  icon: React.ReactNode;
  bg: string;
  hover: string;
  color: string;
  action: (msg: string, url: string) => void;
}

interface PlatformBtnProps {
  platform: Platform;
  message: string;
  url: string;
}

function PlatformBtn({ platform, message, url }: PlatformBtnProps) {
  const [done, setDone] = useState(false);

  const handleClick = () => {
    platform.action(message, url);
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  };

  return (
    <button
      onClick={handleClick}
      className={cn(
        'group relative flex flex-col items-center gap-2 p-3 rounded-2xl border transition-all duration-200',
        'border-border/50 bg-card',
        platform.hover,
        done && 'scale-95',
      )}
    >
      <div
        className={cn(
          'w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-200',
          platform.bg,
          'group-hover:scale-110',
          done && 'bg-green-500/20',
        )}
      >
        {done
          ? <Check className="w-5 h-5 text-green-500" />
          : <span className={cn('w-5 h-5', platform.color, done && 'text-green-500')}>
              {platform.icon}
            </span>
        }
      </div>
      <span className="text-[11px] font-medium text-muted-foreground group-hover:text-foreground transition-colors leading-none">
        {done ? 'Aberto!' : platform.label}
      </span>
    </button>
  );
}

/* ─── Main Dialog ──────────────────────────────────────────────────────────── */

interface ShareSimuladoDialogProps {
  quiz: QuizMenuData;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function ShareSimuladoDialog({ quiz, open, onOpenChange }: ShareSimuladoDialogProps) {
  const url = buildShareUrl(quiz.id);
  const [message, setMessage] = useState(() => buildMessage(quiz, url));
  const [msgExpanded, setMsgExpanded] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [msgCopied, setMsgCopied] = useState(false);
  const canNativeShare = typeof navigator !== 'undefined' && !!navigator.share;

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2500);
    } catch { /* noop */ }
  }, [url]);

  const copyMsg = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(message);
      setMsgCopied(true);
      setTimeout(() => setMsgCopied(false), 2500);
    } catch { /* noop */ }
  }, [message]);

  const platforms: Platform[] = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: <WhatsAppIcon className="w-5 h-5" />,
      bg: 'bg-[#25D366]/10',
      hover: 'hover:border-[#25D366]/40 hover:bg-[#25D366]/5 hover:shadow-sm',
      color: 'text-[#25D366]',
      action: (msg) => window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank'),
    },
    {
      id: 'telegram',
      label: 'Telegram',
      icon: <TelegramIcon className="w-5 h-5" />,
      bg: 'bg-[#229ED9]/10',
      hover: 'hover:border-[#229ED9]/40 hover:bg-[#229ED9]/5 hover:shadow-sm',
      color: 'text-[#229ED9]',
      action: (msg, u) => window.open(`https://t.me/share/url?url=${encodeURIComponent(u)}&text=${encodeURIComponent(msg.split('\n').slice(0, 3).join('\n'))}`, '_blank'),
    },
    {
      id: 'email',
      label: 'E-mail',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
          <rect width="20" height="16" x="2" y="4" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
      ),
      bg: 'bg-primary/10',
      hover: 'hover:border-primary/40 hover:bg-primary/5 hover:shadow-sm',
      color: 'text-primary',
      action: (msg, u) => {
        const subject = encodeURIComponent(`Simulado no NEXUSAI: ${quiz.title}`);
        const body = encodeURIComponent(msg);
        window.open(`mailto:?subject=${subject}&body=${body}`, '_self');
      },
    },
    {
      id: 'linkedin',
      label: 'LinkedIn',
      icon: <LinkedInIcon className="w-5 h-5" />,
      bg: 'bg-[#0A66C2]/10',
      hover: 'hover:border-[#0A66C2]/40 hover:bg-[#0A66C2]/5 hover:shadow-sm',
      color: 'text-[#0A66C2]',
      action: (_msg, u) => window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(u)}`, '_blank'),
    },
    {
      id: 'facebook',
      label: 'Facebook',
      icon: <FacebookIcon className="w-5 h-5" />,
      bg: 'bg-[#1877F2]/10',
      hover: 'hover:border-[#1877F2]/40 hover:bg-[#1877F2]/5 hover:shadow-sm',
      color: 'text-[#1877F2]',
      action: (_msg, u) => window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}`, '_blank'),
    },
    {
      id: 'twitter',
      label: 'X (Twitter)',
      icon: <XIcon className="w-5 h-5" />,
      bg: 'bg-foreground/5',
      hover: 'hover:border-foreground/20 hover:bg-foreground/5 hover:shadow-sm',
      color: 'text-foreground',
      action: (msg, u) => window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(msg.split('\n').slice(0, 4).join('\n'))}&url=${encodeURIComponent(u)}`, '_blank'),
    },
    {
      id: 'discord',
      label: 'Discord',
      icon: <DiscordIcon className="w-5 h-5" />,
      bg: 'bg-[#5865F2]/10',
      hover: 'hover:border-[#5865F2]/40 hover:bg-[#5865F2]/5 hover:shadow-sm',
      color: 'text-[#5865F2]',
      action: async (msg) => {
        await navigator.clipboard.writeText(msg);
        window.open('https://discord.com', '_blank');
      },
    },
    {
      id: 'teams',
      label: 'Teams',
      icon: <TeamsIcon className="w-5 h-5" />,
      bg: 'bg-[#6264A7]/10',
      hover: 'hover:border-[#6264A7]/40 hover:bg-[#6264A7]/5 hover:shadow-sm',
      color: 'text-[#6264A7]',
      action: (_msg, u) => window.open(`https://teams.microsoft.com/share?href=${encodeURIComponent(u)}&referrer=nexusai`, '_blank'),
    },
    ...(canNativeShare ? [{
      id: 'native',
      label: 'Compartilhar',
      icon: <Share2 className="w-5 h-5" />,
      bg: 'bg-green-500/10',
      hover: 'hover:border-green-500/40 hover:bg-green-500/5 hover:shadow-sm',
      color: 'text-green-500',
      action: async (msg: string, u: string) => {
        try {
          await navigator.share({ title: quiz.title, text: msg, url: u });
        } catch { /* cancelled */ }
      },
    } as Platform] : []),
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-[520px] p-0 overflow-hidden rounded-2xl gap-0">

        {/* Header gradient */}
        <div className="relative px-6 pt-6 pb-5 bg-gradient-to-br from-primary/8 via-card to-card border-b border-border/60">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <Share2 className="h-5 w-5 text-primary" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold leading-snug">Compartilhar Simulado</DialogTitle>
                <p className="text-xs text-muted-foreground mt-0.5 truncate">{quiz.title}</p>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="px-6 py-5 space-y-5 max-h-[70vh] overflow-y-auto">

          {/* Platform grid */}
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
              Compartilhar em
            </p>
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
              {platforms.map(p => (
                <PlatformBtn key={p.id} platform={p} message={message} url={url} />
              ))}
            </div>
          </div>

          {/* Message preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Mensagem automática
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={copyMsg}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {msgCopied
                    ? <><Check className="h-3 w-3 text-green-500" /><span className="text-green-500">Copiada!</span></>
                    : <><Copy className="h-3 w-3" />Copiar</>
                  }
                </button>
                <button
                  onClick={() => setMsgExpanded(v => !v)}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {msgExpanded
                    ? <><ChevronUp className="h-3 w-3" />Ocultar</>
                    : <><ChevronDown className="h-3 w-3" />Editar</>
                  }
                </button>
              </div>
            </div>

            {msgExpanded ? (
              <textarea
                value={message}
                onChange={e => setMessage(e.target.value)}
                rows={8}
                className={cn(
                  'w-full resize-none rounded-xl border border-border bg-muted/30 px-3 py-2.5',
                  'text-xs text-foreground font-mono leading-relaxed',
                  'focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/40',
                  'transition-all duration-200',
                )}
              />
            ) : (
              <div
                onClick={() => setMsgExpanded(true)}
                className="rounded-xl border border-border bg-muted/30 px-3 py-2.5 cursor-pointer hover:border-primary/30 transition-colors"
              >
                <p className="text-xs text-muted-foreground font-mono leading-relaxed line-clamp-3">
                  {message}
                </p>
                <p className="text-[10px] text-primary mt-1.5">Clique para editar</p>
              </div>
            )}
          </div>

          {/* Copy link */}
          <div className="flex items-center gap-2 p-3 rounded-xl border border-border bg-muted/20">
            <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
            <p className="flex-1 text-xs text-muted-foreground truncate font-mono">{url}</p>
            <button
              onClick={copyLink}
              className={cn(
                'shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200',
                linkCopied
                  ? 'bg-green-500/10 text-green-600 border border-green-500/30'
                  : 'bg-primary text-primary-foreground hover:opacity-90',
              )}
            >
              {linkCopied ? <><Check className="h-3.5 w-3.5" />Copiado!</> : <><Copy className="h-3.5 w-3.5" />Copiar link</>}
            </button>
          </div>

        </div>
      </DialogContent>
    </Dialog>
  );
}
