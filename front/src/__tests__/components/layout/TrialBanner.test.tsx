import { act, fireEvent, render, screen } from '@testing-library/react';
import { TrialBanner } from '@/components/layout/TrialBanner';
import { resetTrialBannerDismissal } from '@/lib/trialBanner';

const mockUseAuth = jest.fn();
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

const freeUser = (id = 'user-1') => ({
  user: { id, email: `${id}@teste.com` },
  trial: { has_active_subscription: false },
});

// Espera o useEffect que lê o localStorage
const flush = () => act(async () => {});

describe('TrialBanner — aparece uma vez por login', () => {
  beforeEach(() => {
    localStorage.clear();
    mockUseAuth.mockReturnValue(freeUser());
  });

  it('mostra o aviso para usuário do plano gratuito', async () => {
    render(<TrialBanner />);
    expect(await screen.findByText(/plano gratuito/i)).toBeInTheDocument();
  });

  it('não mostra para quem tem assinatura ativa', async () => {
    mockUseAuth.mockReturnValue({ ...freeUser(), trial: { has_active_subscription: true } });
    render(<TrialBanner />);
    await flush();
    expect(screen.queryByText(/plano gratuito/i)).not.toBeInTheDocument();
  });

  it('depois de fechado não volta ao trocar de página (remontar)', async () => {
    const { unmount } = render(<TrialBanner />);
    fireEvent.click(await screen.findByLabelText('Fechar aviso'));
    expect(screen.queryByText(/plano gratuito/i)).not.toBeInTheDocument();

    unmount();
    render(<TrialBanner />);
    await flush();
    expect(screen.queryByText(/plano gratuito/i)).not.toBeInTheDocument();
  });

  it('não mostra para administrador', async () => {
    mockUseAuth.mockReturnValue({ ...freeUser(), isAdmin: true });
    render(<TrialBanner />);
    await flush();
    expect(screen.queryByText(/plano gratuito/i)).not.toBeInTheDocument();
  });

  it('volta a aparecer depois de um novo login', async () => {
    const { unmount } = render(<TrialBanner />);
    fireEvent.click(await screen.findByLabelText('Fechar aviso'));
    unmount();

    resetTrialBannerDismissal(); // feito pelo signIn / signUp / login Google / signOut
    render(<TrialBanner />);
    expect(await screen.findByText(/plano gratuito/i)).toBeInTheDocument();
  });

  it('o fechamento de um usuário não esconde o aviso de outro', async () => {
    const { unmount } = render(<TrialBanner />);
    fireEvent.click(await screen.findByLabelText('Fechar aviso'));
    unmount();

    mockUseAuth.mockReturnValue(freeUser('user-2'));
    render(<TrialBanner />);
    expect(await screen.findByText(/plano gratuito/i)).toBeInTheDocument();
  });
});
