'use client';

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

import { API } from '@/lib/api';
import { resetTrialBannerDismissal } from '@/lib/trialBanner';

interface User { id: string; email: string; }

interface AcademicFormation {
  id: string;
  level: string;
  level_display: string;
  course_name: string;
  institution: string;
  status: string;
  status_display: string;
  created_at: string;
  updated_at: string;
}

interface Profile {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  cpf: string;
  phone: string;
  avatar_url: string | null;
  birth_date: string | null;
  city: string;
  state: string;
  is_mesario: boolean;
  is_jurado: boolean;
  is_military: boolean;
  pcd: boolean;
  raca_cor: string;
  raca_cor_display: string;
  education_level: string;
  education_level_display: string;
  academic_formations: AcademicFormation[];
  certifications: any[];
  languages: any[];
  professional_profile: any | null;
}

interface SignUpData {
  first_name: string;
  last_name: string;
  cpf: string;
  phone?: string;
  birth_date?: string | null;
  state?: string;
  city?: string;
  education_type?: string;
  course_name?: string;
  is_mesario?: boolean;
  is_jurado?: boolean;
  is_military?: boolean;
  pcd?: boolean;
  raca_cor?: string;
  signup_plan?: string;
}

interface TrialInfo {
  trial_ends_at: string | null;
  trial_is_active: boolean;
  trial_days_remaining: number;
  has_platform_access: boolean;
  has_active_subscription: boolean;
}

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  roles: string[];
  trial: TrialInfo;
  loading: boolean;
  isAdmin: boolean;
  isCreator: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, data: SignUpData) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function apiFetch(path: string, options: RequestInit = {}) {
  return fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
    credentials: 'include',
  });
}

const DEFAULT_TRIAL: TrialInfo = {
  trial_ends_at: null,
  trial_is_active: false,
  trial_days_remaining: 0,
  has_platform_access: true,
  has_active_subscription: false,
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [trial, setTrial] = useState<TrialInfo>(DEFAULT_TRIAL);
  const [loading, setLoading] = useState(true);

  const isAdmin   = roles.includes('admin');
  const isCreator = roles.includes('creator') || roles.includes('admin');

  const loadMe = async () => {
    try {
      const res = await apiFetch('/accounts/me/');
      if (res.ok) {
        const data = await res.json();
        setUser({ id: data.id, email: data.email });
        setProfile(data.profile ?? null);
        setRoles(data.roles ?? []);
        setTrial({
          trial_ends_at:           data.trial_ends_at ?? null,
          trial_is_active:         data.trial_is_active ?? false,
          trial_days_remaining:    data.trial_days_remaining ?? 0,
          has_platform_access:     data.has_platform_access ?? true,
          has_active_subscription: data.has_active_subscription ?? false,
        });
      } else {
        setUser(null); setProfile(null); setRoles([]); setTrial(DEFAULT_TRIAL);
      }
    } catch {
      setUser(null); setProfile(null); setRoles([]); setTrial(DEFAULT_TRIAL);
    } finally {
      setLoading(false);
    }
  };

  // Verificação inicial
  useEffect(() => { loadMe(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-valida sessão a cada 4 minutos em background
  useEffect(() => {
    const id = setInterval(loadMe, 4 * 60 * 1000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-valida quando o usuário volta para a aba (após ficar em background)
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadMe();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Intercepta qualquer chamada fetch que retorne 401 e desloga imediatamente
  useEffect(() => {
    const orig = window.fetch;
    window.fetch = async (...args: Parameters<typeof fetch>) => {
      const res = await orig(...args);
      if (res.status === 401) {
        setUser(null);
        setProfile(null);
        setRoles([]);
      }
      return res;
    };
    return () => { window.fetch = orig; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = async (email: string, password: string) => {
    try {
      const res = await apiFetch('/accounts/login/', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { error: new Error(err.detail || err.non_field_errors?.[0] || 'Email ou senha incorretos.') };
      }
      const data = await res.json();
      resetTrialBannerDismissal(); // novo login: aviso do plano gratuito volta a aparecer uma vez
      setUser({ id: data.id, email: data.email });
      setProfile(data.profile ?? null);
      setRoles(data.roles ?? []);
      return { error: null };
    } catch (e: any) {
      const isNetwork = !e.message || e.message === 'Failed to fetch' || e.message === 'NetworkError';
      return { error: new Error(isNetwork ? 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.' : e.message) };
    }
  };

  const signUp = async (email: string, password: string, data: SignUpData) => {
    try {
      const res = await apiFetch('/accounts/register/', {
        method: 'POST',
        body: JSON.stringify({ email, password, ...data }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        const msg =
          err.email?.[0] ||
          err.cpf?.[0] ||
          err.password?.[0] ||
          err.detail ||
          'Erro ao cadastrar. Verifique os dados e tente novamente.';
        return { error: new Error(msg) };
      }
      const resp = await res.json();
      resetTrialBannerDismissal();
      setUser({ id: resp.id, email: resp.email });
      setProfile(resp.profile ?? null);
      setRoles(resp.roles ?? []);
      setTrial({
        trial_ends_at:           resp.trial_ends_at ?? null,
        trial_is_active:         resp.trial_is_active ?? false,
        trial_days_remaining:    resp.trial_days_remaining ?? 0,
        has_platform_access:     resp.has_platform_access ?? true,
        has_active_subscription: resp.has_active_subscription ?? false,
      });
      return { error: null };
    } catch (e: any) {
      const isNetwork = !e.message || e.message === 'Failed to fetch' || e.message === 'NetworkError';
      return { error: new Error(isNetwork ? 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.' : e.message) };
    }
  };

  const signOut = async () => {
    await apiFetch('/accounts/logout/', { method: 'POST' });
    resetTrialBannerDismissal();
    setUser(null); setProfile(null); setRoles([]); setTrial(DEFAULT_TRIAL);
  };

  const refreshProfile = async () => { await loadMe(); };

  return (
    <AuthContext.Provider value={{ user, profile, roles, trial, loading, isAdmin, isCreator, signIn, signUp, signOut, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
