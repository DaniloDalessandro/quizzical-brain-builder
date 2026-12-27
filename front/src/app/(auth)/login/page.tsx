'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import GoogleLoginButton from '@/components/ui/GoogleLoginButton';
import { consumeReturnTo } from '@/lib/returnTo';
import { RegisterModal } from '@/components/landing/RegisterModal';
import { SelectPlanModal } from '@/components/landing/SelectPlanModal';
import {
  Brain, Mail, Lock, ArrowRight, Loader2, Shield, Zap,
  CheckCircle, Users, Trophy, BookOpen, Eye, EyeOff,
} from 'lucide-react';

const loginSchema = z.object({
  email:    z.string().trim().email('E-mail inválido'),
  password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres'),
});

const STATS = [
  { value: '10K+',  label: 'Questões no banco',    icon: BookOpen },
  { value: '50K+',  label: 'Simulados realizados', icon: Trophy   },
  { value: '200K+', label: 'Participantes',         icon: Users    },
];

const FEATURES = [
  'Simulados para concursos públicos e seletivos',
  'Questões de certificações e exames técnicos',
  'Banco de questões com IA integrada',
  'Ranking, gabarito e relatórios em tempo real',
];

export default function LoginPage() {
  const router           = useRouter();
  const { user, signIn, loading, isAdmin } = useAuth();
  const [email,          setEmail]          = useState('');
  const [password,       setPassword]       = useState('');
  const [showPassword,   setShowPassword]   = useState(false);
  const [isSubmitting,   setIsSubmitting]   = useState(false);
  const [errors,         setErrors]         = useState<Record<string, string>>({});
  const [focused,        setFocused]        = useState<string | null>(null);
  const [mounted,        setMounted]        = useState(false);
  const [showSelectPlan, setShowSelectPlan] = useState(false);
  const [showRegister,   setShowRegister]   = useState(false);
  const [selectedPlan,   setSelectedPlan]   = useState('');

  useEffect(() => { document.title = 'NexusIA | Login'; }, []);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (user && !loading) router.push(consumeReturnTo() ?? (isAdmin ? '/dashboard' : '/meus-simulados'));
  }, [user, loading, isAdmin, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const result = loginSchema.safeParse({ email, password });
    if (!result.success) {
      const errs: Record<string, string> = {};
      result.error.errors.forEach(err => {
        if (err.path[0]) errs[err.path[0].toString()] = err.message;
      });
      setErrors(errs);
      return;
    }
    setIsSubmitting(true);
    const { error } = await signIn(email, password);
    setIsSubmitting(false);
    if (error) {
      toast.error('Erro no login', { description: error.message });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-accent flex items-center justify-center animate-glow-pulse">
            <Brain className="w-8 h-8 text-white" />
          </div>
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex">

      {/* ── Left Panel ── */}
      <div className="hidden lg:flex lg:w-[58%] xl:w-[60%] relative overflow-hidden flex-col">
        {/* Base gradient */}
        <div className="absolute inset-0 bg-gradient-to-br from-[hsl(260,100%,40%)] via-[hsl(280,100%,50%)] to-[hsl(320,100%,60%)]" />

        {/* Animated grid */}
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage: 'linear-gradient(hsl(0,0%,100%) 1px, transparent 1px), linear-gradient(90deg, hsl(0,0%,100%) 1px, transparent 1px)',
            backgroundSize: '60px 60px',
          }}
        />

        {/* Blobs */}
        <div className="absolute -top-40 -left-40 w-[500px] h-[500px] rounded-full bg-white/10 blur-[80px] animate-blob pointer-events-none" />
        <div className="absolute -bottom-40 -right-40 w-[500px] h-[500px] rounded-full bg-white/10 blur-[80px] animate-blob animation-delay-2000 pointer-events-none" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] rounded-full bg-white/5 blur-[60px] animate-blob animation-delay-4000 pointer-events-none" />

        {/* Floating orbs */}
        <div className="absolute top-[15%] right-[10%] w-20 h-20 rounded-full bg-white/15 blur-md animate-float-gentle pointer-events-none" />
        <div className="absolute bottom-[20%] left-[12%] w-14 h-14 rounded-full bg-white/10 blur-sm animate-float-gentle animation-delay-700 pointer-events-none" />
        <div className="absolute top-[55%] right-[18%] w-10 h-10 rounded-full bg-white/20 blur-sm animate-float-gentle animation-delay-1200 pointer-events-none" />

        {/* Geometric lines */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.06] pointer-events-none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="hexgrid" x="0" y="0" width="80" height="70" patternUnits="userSpaceOnUse">
              <polygon points="40,5 75,22.5 75,57.5 40,75 5,57.5 5,22.5" fill="none" stroke="white" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#hexgrid)" />
        </svg>

        {/* Content */}
        <div className="relative z-10 flex flex-col h-full p-12 xl:p-16">

          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center shadow-lg">
              <Brain className="w-6 h-6 text-white" />
            </div>
            <span className="text-white font-bold text-xl tracking-tight">NexusIA</span>
          </div>

          {/* Main copy */}
          <div className="flex-1 flex flex-col justify-center max-w-lg">
            <div
              className="space-y-6"
              style={{
                opacity: mounted ? 1 : 0,
                transform: mounted ? 'translateY(0)' : 'translateY(20px)',
                transition: 'opacity 0.7s ease, transform 0.7s ease',
              }}
            >
              <h1 className="text-5xl xl:text-6xl font-black text-white leading-[0.95] tracking-tight">
                Prepare-se<br />
                <span className="text-white/70">para passar</span><br />
                em qualquer prova
              </h1>

              <p className="text-white/70 text-lg leading-relaxed max-w-sm">
                Simulados inteligentes para concursos públicos, seletivos, certificações e muito mais.
              </p>

              {/* Feature list */}
              <ul className="space-y-3">
                {FEATURES.map(f => (
                  <li key={f} className="flex items-center gap-3 text-white/80 text-sm">
                    <div className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                      <CheckCircle className="w-3.5 h-3.5 text-white" />
                    </div>
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Stats bar */}
          <div
            className="grid grid-cols-3 gap-4"
            style={{
              opacity: mounted ? 1 : 0,
              transform: mounted ? 'translateY(0)' : 'translateY(20px)',
              transition: 'opacity 0.7s ease 0.3s, transform 0.7s ease 0.3s',
            }}
          >
            {STATS.map(({ value, label, icon: Icon }) => (
              <div key={label} className="bg-white/10 backdrop-blur-sm border border-white/15 rounded-2xl p-4 text-center">
                <Icon className="h-5 w-5 text-white/60 mx-auto mb-2" />
                <p className="text-2xl font-black text-white">{value}</p>
                <p className="text-xs text-white/60 mt-0.5">{label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Floating UI card */}
        <div
          className="absolute top-[22%] right-[-24px] w-56 bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl p-4 shadow-2xl animate-float-gentle animation-delay-500"
          style={{ opacity: mounted ? 1 : 0, transition: 'opacity 0.8s ease 0.5s' }}
        >
          <div className="flex items-center gap-2.5 mb-3">
            <div className="w-8 h-8 rounded-lg bg-green-400/20 flex items-center justify-center">
              <Trophy className="w-4 h-4 text-green-300" />
            </div>
            <div>
              <p className="text-white text-xs font-semibold">Simulado concluído</p>
              <p className="text-white/50 text-xs">há 2 minutos</p>
            </div>
          </div>
          <div className="w-full bg-white/10 rounded-full h-1.5 overflow-hidden">
            <div className="bg-green-400 h-1.5 rounded-full" style={{ width: '92%' }} />
          </div>
          <p className="text-white/60 text-xs mt-1.5 text-right">92% de acertos</p>
        </div>

        <div
          className="absolute bottom-[28%] right-[-20px] w-48 bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl p-4 shadow-2xl animate-float-gentle animation-delay-1200"
          style={{ opacity: mounted ? 1 : 0, transition: 'opacity 0.8s ease 0.8s' }}
        >
          <div className="flex items-center gap-2 mb-2">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-300 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-400" />
            </span>
            <p className="text-white/80 text-xs font-medium">247 online agora</p>
          </div>
          <div className="flex -space-x-2">
            {['bg-pink-400', 'bg-blue-400', 'bg-green-400', 'bg-yellow-400', 'bg-purple-400'].map((c, i) => (
              <div key={i} className={`w-6 h-6 rounded-full ${c} border-2 border-white/20 flex items-center justify-center text-white text-[9px] font-bold`}>
                {String.fromCharCode(65 + i)}
              </div>
            ))}
            <div className="w-6 h-6 rounded-full bg-white/20 border-2 border-white/20 flex items-center justify-center text-white text-[9px] font-bold">
              +
            </div>
          </div>
        </div>
      </div>

      {/* ── Right Panel ── */}
      <div className="flex-1 flex items-center justify-center relative overflow-hidden bg-background p-6">
        {/* Subtle background pattern */}
        <div
          className="absolute inset-0 pointer-events-none opacity-40"
          style={{
            backgroundImage: 'radial-gradient(circle at 1px 1px, hsl(var(--primary)/0.08) 1px, transparent 0)',
            backgroundSize: '32px 32px',
          }}
        />
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/5 rounded-full blur-[80px] pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-72 h-72 bg-accent/5 rounded-full blur-[60px] pointer-events-none" />

        {/* Card */}
        <div
          className="relative w-full max-w-[420px]"
          style={{
            opacity: mounted ? 1 : 0,
            transform: mounted ? 'translateY(0)' : 'translateY(24px)',
            transition: 'opacity 0.6s ease 0.1s, transform 0.6s ease 0.1s',
          }}
        >
          {/* Mobile logo */}
          <div className="lg:hidden flex items-center justify-center gap-2.5 mb-8">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-lg">
              <Brain className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-xl">NexusIA</span>
          </div>

          {/* Heading */}
          <div className="mb-8">
            <h2 className="text-3xl font-black tracking-tight text-foreground">Bem-vindo de volta</h2>
            <p className="text-muted-foreground mt-1.5">Acesse sua conta e continue estudando</p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5">

            {/* Email */}
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-sm font-medium">E-mail</Label>
              <div className="relative">
                <Mail
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors duration-200 pointer-events-none"
                  style={{ color: focused === 'email' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}
                />
                <Input
                  id="email"
                  type="email"
                  placeholder="seu@email.com"
                  autoComplete="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  onFocus={() => setFocused('email')}
                  onBlur={() => setFocused(null)}
                  className="pl-10 h-12 rounded-xl transition-all duration-200"
                  style={{
                    borderColor: errors.email
                      ? 'hsl(var(--destructive))'
                      : focused === 'email'
                        ? 'hsl(var(--primary)/0.6)'
                        : undefined,
                    boxShadow: focused === 'email' && !errors.email
                      ? '0 0 0 3px hsl(var(--primary)/0.12)'
                      : undefined,
                  }}
                />
              </div>
              {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-sm font-medium">Senha</Label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-primary hover:text-primary/80 font-medium transition-colors"
                >
                  Esqueceu a senha?
                </Link>
              </div>
              <div className="relative">
                <Lock
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors duration-200 pointer-events-none"
                  style={{ color: focused === 'password' ? 'hsl(var(--primary))' : 'hsl(var(--muted-foreground))' }}
                />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  onFocus={() => setFocused('password')}
                  onBlur={() => setFocused(null)}
                  className="pl-10 pr-10 h-12 rounded-xl transition-all duration-200"
                  style={{
                    borderColor: errors.password
                      ? 'hsl(var(--destructive))'
                      : focused === 'password'
                        ? 'hsl(var(--primary)/0.6)'
                        : undefined,
                    boxShadow: focused === 'password' && !errors.password
                      ? '0 0 0 3px hsl(var(--primary)/0.12)'
                      : undefined,
                  }}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword(p => !p)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
            </div>

            {/* Submit */}
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-12 rounded-xl font-semibold text-sm text-white flex items-center justify-center gap-2.5 transition-all duration-200 disabled:opacity-60 disabled:cursor-not-allowed mt-2"
              style={{
                background: 'linear-gradient(135deg, hsl(var(--primary)), hsl(var(--accent)))',
                boxShadow: isSubmitting ? 'none' : '0 6px 24px -6px hsl(var(--primary)/0.55)',
              }}
              onMouseEnter={e => {
                if (!isSubmitting) {
                  (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)';
                  (e.currentTarget as HTMLElement).style.boxShadow = '0 10px 32px -6px hsl(var(--primary)/0.65)';
                }
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
                (e.currentTarget as HTMLElement).style.boxShadow = '0 6px 24px -6px hsl(var(--primary)/0.55)';
              }}
              onMouseDown={e => { (e.currentTarget as HTMLElement).style.transform = 'scale(0.985)'; }}
              onMouseUp={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)'; }}
            >
              {isSubmitting ? (
                <><Loader2 className="h-4 w-4 animate-spin" />Entrando...</>
              ) : (
                <>Entrar na plataforma<ArrowRight className="h-4 w-4" /></>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="flex items-center gap-3 my-6">
            <div className="flex-1 h-px bg-border/60" />
            <span className="text-xs text-muted-foreground">ou</span>
            <div className="flex-1 h-px bg-border/60" />
          </div>

          {/* Google */}
          <GoogleLoginButton label="Entrar com Google" className="w-full h-12" />

          {/* Register link */}
          <button
            type="button"
            onClick={() => setShowSelectPlan(true)}
            className="flex items-center justify-center gap-2 w-full h-12 rounded-xl border border-border/80 text-sm font-medium text-foreground hover:bg-muted/50 hover:border-primary/30 transition-all duration-200 mt-3"
          >
            Criar nova conta
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
          </button>
          <SelectPlanModal
            open={showSelectPlan}
            onClose={() => setShowSelectPlan(false)}
            onSelect={planId => {
              setSelectedPlan(planId);
              setShowSelectPlan(false);
              setShowRegister(true);
            }}
          />
          <RegisterModal
            open={showRegister}
            initialPlan={selectedPlan}
            onClose={() => setShowRegister(false)}
          />

          {/* Trust badges */}
          <div className="flex items-center justify-center gap-5 mt-8 text-xs text-muted-foreground">
            {[
              { icon: Shield, text: 'Dados protegidos' },
              { icon: Zap,    text: 'Acesso imediato'  },
            ].map(({ icon: Icon, text }) => (
              <div key={text} className="flex items-center gap-1.5">
                <Icon className="h-3.5 w-3.5 text-primary/70" />
                {text}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
