import { renderHook, act, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import React from 'react';

const mockMe = {
  id: 'user-1',
  email: 'admin@test.com',
  roles: ['admin'],
  profile: {
    id: 'profile-1',
    first_name: 'Admin',
    last_name: 'User',
    full_name: 'Admin User',
    cpf: '',
    phone: '',
    avatar_url: null,
    birth_date: null,
    city: '',
    state: '',
    is_mesario: false,
    is_jurado: false,
    is_military: false,
    pcd: false,
    raca_cor: '',
    raca_cor_display: '',
    education_level: '',
    education_level_display: '',
    academic_formations: [],
    certifications: [],
    languages: [],
    professional_profile: null,
  },
};

function makeFetch(body: unknown, status = 200) {
  return jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });
}

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

describe('useAuth', () => {
  beforeEach(() => {
    global.fetch = makeFetch(mockMe, 200);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('throws when used outside AuthProvider', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useAuth())).toThrow('useAuth must be used within AuthProvider');
    consoleError.mockRestore();
  });

  it('starts with loading=true and resolves to user on success', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user?.email).toBe('admin@test.com');
  });

  it('sets isAdmin=true for admin role', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isAdmin).toBe(true);
    expect(result.current.isCreator).toBe(true);
  });

  it('sets user=null on 401 from /me/', async () => {
    global.fetch = makeFetch({ detail: 'Not authenticated.' }, 401);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.isAdmin).toBe(false);
  });

  it('sets user=null on network error', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Failed to fetch'));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it('signIn updates user state on success', async () => {
    // First call (/me/): unauthenticated, second call (/login/): success
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve(mockMe) });

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      const res = await result.current.signIn('admin@test.com', 'password');
      expect(res.error).toBeNull();
    });
    expect(result.current.user?.email).toBe('admin@test.com');
  });

  it('signIn returns error on wrong credentials', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 401, json: () => Promise.resolve({}) })
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: () => Promise.resolve({ detail: 'E-mail ou senha incorretos.' }),
      });

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      const res = await result.current.signIn('wrong@test.com', 'bad');
      expect(res.error).not.toBeNull();
      expect(res.error?.message).toContain('E-mail ou senha');
    });
  });

  it('signOut clears user state', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user).not.toBeNull());

    global.fetch = makeFetch({ detail: 'Logged out.' }, 200);
    await act(async () => {
      await result.current.signOut();
    });
    expect(result.current.user).toBeNull();
  });

  it('isCreator is true for creator role', async () => {
    global.fetch = makeFetch({ id: 'u2', email: 'creator@test.com', roles: ['creator'], profile: null }, 200);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isCreator).toBe(true);
    expect(result.current.isAdmin).toBe(false);
  });

  it('isCreator is true for admin role', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isCreator).toBe(true);
  });

  it('profile is set from /me/ response', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.profile?.first_name).toBe('Admin');
  });

  it('refreshProfile re-fetches user data', async () => {
    const updatedMe = { ...mockMe, email: 'updated@test.com' };
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve(mockMe) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve(updatedMe) });

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user?.email).toBe('admin@test.com'));

    await act(async () => {
      await result.current.refreshProfile();
    });
    expect(result.current.user?.email).toBe('updated@test.com');
  });
});
