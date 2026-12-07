'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { useAuth } from '@/hooks/useAuth';
import { useNotifications } from '@/hooks/useNotifications';
import { UserAvatar, PREMIUM_RING } from '@/components/common/UserAvatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { RedeemVoucherDialog } from '@/components/vouchers/RedeemVoucherDialog';
import {
  Brain, Home, Trophy, User, LogOut, Shield,
  BookmarkCheck, Users, HelpCircle, Sun, Moon, Monitor,
  Bell, Mail, CheckCheck, Info, Menu, ShieldCheck, Megaphone,
  Clock, AlertTriangle, TrendingDown, Sparkles, FileText, GraduationCap, Zap,
  ChevronDown, CreditCard, Gem, CalendarClock, Ticket,
} from 'lucide-react';

const THEMES = [
  { value: 'light',  icon: Sun,     label: 'Claro'   },
  { value: 'dark',   icon: Moon,    label: 'Escuro'  },
  { value: 'system', icon: Monitor, label: 'Sistema' },
] as const;

const NOTIF_ICONS: Record<string, typeof Bell> = {
  quiz_invite:       Mail,
  invite_accepted:   CheckCheck,
  invite_declined:   Info,
  quiz_finished:     Trophy,
  quiz_status:       Info,
  quiz_ending_72h:   Clock,
  quiz_ending_24h:   AlertTriangle,
  ranking_drop:      TrendingDown,
  performance_agent: Sparkles,
  premium_welcome:   Gem,
  premium_expiring:  CalendarClock,
};

function fmtRelative(dateStr: string) {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60)   return 'agora';
  if (diff < 3600) return `${Math.floor(diff / 60)}min atrás`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h atrás`;
  return new Date(dateStr).toLocaleDateString('pt-BR');
}

type NavLeaf = { path: string; label: string; icon: typeof Home };
type NavGroup = {
  label: string;
  icon: typeof Home;
  children: NavLeaf[];
};
type NavEntry = { kind: 'link'; path: string; label: string; icon: typeof Home }
              | { kind: 'group' } & NavGroup;

export default function Navbar() {
  const { user, profile, trial, isAdmin, signOut } = useAuth();
  const pathname = usePathname();
  const router   = useRouter();
  const { theme, setTheme } = useTheme();
  const { notifications, unreadCount, markRead, markAllRead } = useNotifications();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [voucherOpen, setVoucherOpen] = useState(false);
  const [mobileOpenGroup, setMobileOpenGroup] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState('#');

  const navGroups: NavEntry[] = user ? [
    { kind: 'link',  path: '/dashboard', label: 'Início', icon: Home },
    { kind: 'group', label: 'Quizzes & Simulados', icon: Zap, children: [
        { path: '/meus-simulados', label: 'Meus Simulados', icon: BookmarkCheck },
        { path: '/meus-quizzes',   label: 'Meus Quizzes',   icon: Zap           },
      ],
    },
    { kind: 'group', label: 'Editais & Convites', icon: FileText, children: [
        { path: '/editais',  label: 'Editais',  icon: FileText },
        { path: '/convites', label: 'Convites', icon: Mail     },
      ],
    },
    ...(isAdmin ? [{
      kind: 'group' as const, label: 'Administração', icon: Shield, children: [
        { path: '/admin',              label: 'Dashboard',  icon: Shield      },
        { path: '/admin/usuarios',     label: 'Usuários',   icon: Users       },
        { path: '/admin/permissoes',   label: 'Permissões', icon: ShieldCheck },
        { path: '/admin/comunicacao',  label: 'Comunicação',icon: Megaphone   },
        { path: '/admin/vouchers',     label: 'Vouchers',   icon: Ticket      },
      ],
    }] : []),
    { kind: 'link', path: '/ajuda', label: 'Ajuda', icon: HelpCircle },
  ] : [];

  const isHomepage = !user && pathname === '/';
  const sectionLinks = [
    { href: '#',                label: 'Início'          },
    { href: '#funcionalidades', label: 'Funcionalidades' },
    { href: '#como-funciona',   label: 'Como funciona'   },
    { href: '#beneficios',      label: 'Benefícios'      },
    { href: '#planos',          label: 'Planos'          },
    { href: '#comecar',         label: 'Começar'         },
  ];

  // Rastreia seção visível enquanto o usuário rola
  useEffect(() => {
    if (!isHomepage) return;
    const sectionIds = ['funcionalidades', 'como-funciona', 'beneficios', 'planos', 'comecar'];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveSection(`#${entry.target.id}`);
          }
        }
      },
      { rootMargin: '-20% 0px -70% 0px' },
    );
    sectionIds.forEach(id => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    // Quando o topo da página está visível, ativa "Início"
    const onScroll = () => {
      if (window.scrollY < 120) setActiveSection('#');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { observer.disconnect(); window.removeEventListener('scroll', onScroll); };
  }, [isHomepage]);

  const handleSectionClick = (href: string) => {
    setActiveSection(href);
    if (href === '#') { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const el = document.getElementById(href.slice(1));
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleNotifClick = (n: (typeof notifications)[0]) => {
    if (!n.is_read) markRead(n.id);
    if (n.link) router.push(n.link);
  };

  return (
    <>
      <nav className="sticky top-0 z-50 w-full border-b border-border/50 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="flex h-16 items-center justify-between w-full px-4 lg:px-6">
          <div className="flex items-center gap-8">
            <Link href={user ? '/dashboard' : '/'} className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center">
                <Brain className="w-5 h-5 text-primary-foreground" />
              </div>
              <span className="font-bold text-xl hidden sm:block">NexusIA</span>
            </Link>

            <div className="hidden md:flex items-center gap-0.5">
              {isHomepage
                ? sectionLinks.map(({ href, label }) => (
                    <button
                      key={href}
                      onClick={() => handleSectionClick(href)}
                      className={cn(
                        'relative text-sm font-medium transition-all px-3 py-1.5 rounded-md',
                        activeSection === href
                          ? 'text-primary bg-primary/8'
                          : 'text-foreground/75 hover:text-foreground hover:bg-muted/60',
                      )}
                    >
                      {label}
                      {activeSection === href && (
                        <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-primary rounded-full" />
                      )}
                    </button>
                  ))
                : navGroups.map(entry => {
                    if (entry.kind === 'link') {
                      const isActive = pathname === entry.path;
                      return (
                        <Link key={entry.path} href={entry.path}>
                          <button
                            className={cn(
                              'flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-lg transition-colors',
                              isActive
                                ? 'bg-primary/10 text-primary'
                                : 'text-foreground/75 hover:text-foreground hover:bg-muted/60',
                            )}
                          >
                            <entry.icon className="h-4 w-4" />
                            {entry.label}
                          </button>
                        </Link>
                      );
                    }
                    // group with dropdown
                    const isGroupActive = entry.children.some(c => pathname === c.path);
                    return (
                      <DropdownMenu key={entry.label}>
                        <DropdownMenuTrigger asChild>
                          <button
                            className={cn(
                              'flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-lg transition-colors outline-none',
                              isGroupActive
                                ? 'bg-primary/10 text-primary'
                                : 'text-foreground/75 hover:text-foreground hover:bg-muted/60',
                            )}
                          >
                            <entry.icon className="h-4 w-4" />
                            {entry.label}
                            <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="min-w-[200px] p-1.5">
                          {entry.children.map(child => {
                            const isChildActive = pathname === child.path;
                            return (
                              <DropdownMenuItem key={child.path} asChild>
                                <Link
                                  href={child.path}
                                  className={cn(
                                    'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-semibold cursor-pointer',
                                    isChildActive
                                      ? 'bg-primary/10 text-primary'
                                      : 'text-foreground/75',
                                  )}
                                >
                                  <child.icon className="h-4 w-4" />
                                  {child.label}
                                </Link>
                              </DropdownMenuItem>
                            );
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    );
                  })
              }
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* ── Mobile hamburger ─────────────────────────────────────── */}
            {(navGroups.length > 0 || isHomepage) && (
              <Button
                variant="ghost"
                size="icon"
                className="md:hidden h-9 w-9"
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="h-5 w-5" />
              </Button>
            )}

            {!user && (
              <div className="flex items-center gap-2">
                <Link href="/login">
                  <Button variant="ghost" size="sm">Entrar</Button>
                </Link>
                <Button
                  size="sm"
                  className="bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white"
                  onClick={() => window.dispatchEvent(new CustomEvent('open-register-modal'))}
                >
                  Registrar
                </Button>
              </div>
            )}

            {/* ── Assinar button (free plan users) ───────────────────── */}
            {/* Admin não é cliente: não vê o "Assinar". */}
            {user && !isAdmin && !trial.has_active_subscription && (
              <Link href="/assinar" className="hidden sm:block">
                <Button size="sm" className="gap-1.5 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-white">
                  <Sparkles className="h-3.5 w-3.5" />
                  Assinar
                </Button>
              </Link>
            )}

            {/* ── Notification bell ───────────────────────────────────── */}
            {user && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="relative h-9 w-9">
                    <Bell className="h-4.5 w-4.5" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center leading-none">
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-80 p-0" align="end">
                  <div className="flex items-center justify-between px-3 py-2.5 border-b">
                    <span className="text-sm font-semibold">Notificações</span>
                    {unreadCount > 0 && (
                      <button
                        onClick={markAllRead}
                        className="text-[11px] text-primary hover:underline"
                      >
                        Marcar tudo como lido
                      </button>
                    )}
                  </div>
                  <ScrollArea className="max-h-96">
                    {notifications.length === 0 ? (
                      <div className="py-8 text-center">
                        <Bell className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                        <p className="text-xs text-muted-foreground">Nenhuma notificação</p>
                      </div>
                    ) : (
                      notifications.map(n => {
                        const Icon = NOTIF_ICONS[n.type] ?? Bell;
                        return (
                          <button
                            key={n.id}
                            onClick={() => handleNotifClick(n)}
                            className={cn(
                              'w-full flex items-start gap-3 px-3 py-3 text-left hover:bg-muted/50 transition-colors border-b last:border-0',
                              !n.is_read && 'bg-primary/5',
                            )}
                          >
                            <div className={cn(
                              'mt-0.5 shrink-0 w-7 h-7 rounded-full flex items-center justify-center',
                              !n.is_read ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground',
                            )}>
                              <Icon className="h-3.5 w-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className={cn('text-[13px] leading-snug line-clamp-2', !n.is_read && 'font-medium')}>
                                {n.title}
                              </p>
                              {n.body && (
                                <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-3">{n.body}</p>
                              )}
                              <p className="text-[10px] text-muted-foreground/60 mt-1">{fmtRelative(n.created_at)}</p>
                            </div>
                            {!n.is_read && (
                              <div className="shrink-0 w-2 h-2 rounded-full bg-primary mt-1.5" />
                            )}
                          </button>
                        );
                      })
                    )}
                  </ScrollArea>
                  <div className="border-t px-3 py-2">
                    <Link href="/notificacoes" className="text-xs text-primary hover:underline">
                      Ver todas as notificações →
                    </Link>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* ── User menu ────────────────────────────────────────────── */}
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    aria-label={trial.has_active_subscription ? 'Menu do usuário (Premium)' : 'Menu do usuário'}
                    className={cn(
                      'relative h-10 w-10 rounded-full p-0 overflow-hidden',
                      // O botão recorta a imagem, então o anel do Premium fica nele.
                      trial.has_active_subscription && PREMIUM_RING,
                    )}
                  >
                    <UserAvatar avatarUrl={profile?.avatar_url} name={profile?.full_name} className="w-full h-full" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-56" align="end" forceMount>
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium leading-none">
                        {profile?.first_name || profile?.last_name
                          ? `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim()
                          : user?.email}
                      </p>
                      <p className="text-xs leading-none text-muted-foreground">{user?.email}</p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1.5">
                    <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/60">
                      {THEMES.map(({ value, icon: Icon, label }) => (
                        <Tooltip key={value}>
                          <TooltipTrigger asChild>
                            <button
                              onClick={() => setTheme(value)}
                              className={cn(
                                'flex-1 flex items-center justify-center h-7 rounded-md transition-all duration-200',
                                'hover:bg-background/80',
                                theme === value
                                  ? 'bg-background shadow-sm border border-border text-foreground'
                                  : 'text-muted-foreground hover:text-foreground',
                              )}
                            >
                              <Icon className="h-3.5 w-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="bottom" className="text-xs">{label}</TooltipContent>
                        </Tooltip>
                      ))}
                    </div>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href="/profile" className="flex items-center gap-2 cursor-pointer">
                      <User className="h-4 w-4" />Meu Perfil
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/meus-simulados" className="flex items-center gap-2 cursor-pointer">
                      <BookmarkCheck className="h-4 w-4" />Meus Simulados
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/meus-quizzes" className="flex items-center gap-2 cursor-pointer">
                      <Zap className="h-4 w-4" />Meus Quizzes
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link href="/plano-estudos" className="flex items-center gap-2 cursor-pointer">
                      <GraduationCap className="h-4 w-4" />Meus Planos de Estudo
                    </Link>
                  </DropdownMenuItem>
                  {trial.has_active_subscription ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/profile" className="flex items-center gap-2 cursor-pointer font-medium text-amber-600 focus:text-amber-600 dark:text-amber-400 dark:focus:text-amber-400">
                          <Gem className="h-4 w-4" />Plano premium
                        </Link>
                      </DropdownMenuItem>
                    </>
                  ) : !isAdmin && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild>
                        <Link href="/assinar" className="flex items-center gap-2 cursor-pointer text-primary focus:text-primary">
                          <CreditCard className="h-4 w-4" />Assinar plano premium
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => setVoucherOpen(true)}
                        className="flex items-center gap-2 cursor-pointer"
                      >
                        <Ticket className="h-4 w-4" />Inserir voucher
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => signOut()}
                    className="flex items-center gap-2 cursor-pointer text-destructive focus:text-destructive"
                  >
                    <LogOut className="h-4 w-4" />Sair
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        </div>
      </nav>
      {/* ── Mobile nav drawer ─────────────────────────────────────────── */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="w-72 p-0 flex flex-col">
          <div className="flex items-center gap-2.5 p-4 border-b border-border/50">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0">
              <Brain className="w-5 h-5 text-primary-foreground" />
            </div>
            <span className="font-bold text-lg">NexusIA</span>
          </div>

          <ScrollArea className="flex-1">
            <nav className="px-2 py-3 space-y-1">
              {isHomepage
                ? sectionLinks.map(({ href, label }) => (
                    <button
                      key={href}
                      onClick={() => { handleSectionClick(href); setMobileMenuOpen(false); }}
                      className={cn(
                        'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors w-full text-left',
                        activeSection === href
                          ? 'bg-primary/10 text-primary'
                          : 'text-foreground hover:bg-muted',
                      )}
                    >
                      {activeSection === href && <span className="w-1 h-4 bg-primary rounded-full shrink-0" />}
                      {label}
                    </button>
                  ))
                : navGroups.map(entry => {
                    if (entry.kind === 'link') {
                      const isActive = pathname === entry.path;
                      return (
                        <Link
                          key={entry.path}
                          href={entry.path}
                          onClick={() => setMobileMenuOpen(false)}
                          className={cn(
                            'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors',
                            isActive ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted',
                          )}
                        >
                          <entry.icon className="h-4 w-4 shrink-0" />
                          {entry.label}
                        </Link>
                      );
                    }
                    const isGroupActive = entry.children.some(c => pathname === c.path);
                    const isOpen = mobileOpenGroup === entry.label;
                    return (
                      <div key={entry.label}>
                        <button
                          onClick={() => setMobileOpenGroup(isOpen ? null : entry.label)}
                          className={cn(
                            'flex items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors',
                            isGroupActive ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted',
                          )}
                        >
                          <entry.icon className="h-4 w-4 shrink-0" />
                          <span className="flex-1 text-left">{entry.label}</span>
                          <ChevronDown className={cn('h-4 w-4 transition-transform duration-150', isOpen && 'rotate-180')} />
                        </button>
                        {isOpen && (
                          <div className="ml-4 mt-0.5 space-y-0.5 border-l border-border pl-3">
                            {entry.children.map(child => {
                              const isChildActive = pathname === child.path;
                              return (
                                <Link
                                  key={child.path}
                                  href={child.path}
                                  onClick={() => setMobileMenuOpen(false)}
                                  className={cn(
                                    'flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                                    isChildActive ? 'bg-primary/10 text-primary' : 'text-foreground/80 hover:bg-muted',
                                  )}
                                >
                                  <child.icon className="h-4 w-4 shrink-0" />
                                  {child.label}
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
              }
            </nav>
          </ScrollArea>

          {user && (
            <div className="border-t border-border/50 p-4 space-y-3">
              <div className="flex items-center gap-3">
                <UserAvatar avatarUrl={profile?.avatar_url} name={profile?.full_name} size="md" premium={trial.has_active_subscription} />
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                  {profile?.first_name || profile?.last_name
                    ? `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim()
                    : user?.email}
                </p>
                  <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                </div>
              </div>
              {!trial.has_active_subscription && (
                <button
                  onClick={() => { setMobileMenuOpen(false); setVoucherOpen(true); }}
                  className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-foreground hover:bg-muted transition-colors"
                >
                  <Ticket className="h-4 w-4" />Inserir voucher
                </button>
              )}
              <button
                onClick={() => { signOut(); setMobileMenuOpen(false); }}
                className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-destructive hover:bg-destructive/10 transition-colors"
              >
                <LogOut className="h-4 w-4" />Sair
              </button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {user && !trial.has_active_subscription && (
        <RedeemVoucherDialog open={voucherOpen} onOpenChange={setVoucherOpen} />
      )}
    </>
  );
}
