'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Brain, Menu, X, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const NAV_LINKS = [
  { label: 'Início',         href: '#inicio'          },
  { label: 'Funcionalidades', href: '#funcionalidades' },
  { label: 'Como funciona',  href: '#como-funciona'   },
  { label: 'Planos',         href: '#planos'          },
  { label: 'FAQ',            href: '#faq'             },
];

function scrollTo(id: string) {
  const el = document.querySelector(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

interface LandingNavbarProps {
  onOpenRegister: () => void;
}

export function LandingNavbar({ onOpenRegister }: LandingNavbarProps) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onResize = () => { if (window.innerWidth >= 768) setMenuOpen(false); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleLink = (href: string) => {
    setMenuOpen(false);
    scrollTo(href);
  };

  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-50 transition-all duration-300',
        'bg-background/95 backdrop-blur-md border-b border-border/80',
        scrolled ? 'shadow-sm' : 'shadow-none',
      )}
    >
      <div className="container flex h-16 items-center justify-between gap-4">

        {/* Logo */}
        <button
          onClick={() => scrollTo('#inicio')}
          className="flex items-center gap-2.5 group shrink-0"
          aria-label="Ir para o início"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-sm group-hover:shadow-md transition-shadow">
            <Brain className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="font-black text-base tracking-tight bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
            NexusIA
          </span>
        </button>

        {/* Links - desktop */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Navegação principal">
          {NAV_LINKS.map(({ label, href }) => (
            <button
              key={href}
              onClick={() => handleLink(href)}
              className="px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors rounded-md hover:bg-muted/70"
            >
              {label}
            </button>
          ))}
        </nav>

        {/* CTAs - desktop */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <Link href="/login">
            <Button variant="ghost" size="sm" className="text-sm text-muted-foreground hover:text-foreground">
              Entrar
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={onOpenRegister}
            className="gap-1.5 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-sm text-primary-foreground"
          >
            Começar grátis
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* Hamburger - mobile */}
        <button
          className="md:hidden p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
          onClick={() => setMenuOpen(v => !v)}
          aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Menu mobile */}
      {menuOpen && (
        <div className="md:hidden border-t border-border/80 bg-background">
          <nav className="container py-4 flex flex-col gap-1" aria-label="Navegação mobile">
            {NAV_LINKS.map(({ label, href }) => (
              <button
                key={href}
                onClick={() => handleLink(href)}
                className="text-left px-3 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/70 rounded-md transition-colors"
              >
                {label}
              </button>
            ))}
            <div className="flex flex-col gap-2 pt-3 mt-1 border-t border-border/80">
              <Link href="/login" onClick={() => setMenuOpen(false)}>
                <Button variant="outline" size="sm" className="w-full">
                  Entrar
                </Button>
              </Link>
              <Button
                size="sm"
                onClick={() => { setMenuOpen(false); onOpenRegister(); }}
                className="w-full gap-1.5 bg-gradient-to-r from-primary to-accent hover:opacity-90 border-0 text-primary-foreground"
              >
                Começar grátis agora
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
