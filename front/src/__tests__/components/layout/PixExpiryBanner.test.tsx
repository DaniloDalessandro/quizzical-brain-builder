import { render, screen, waitFor } from '@testing-library/react';
import { PixExpiryBanner, daysUntil } from '@/components/layout/PixExpiryBanner';

const mockUseAuth = jest.fn();
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

const DAY = 86_400_000;
const inDays = (d: number) => new Date(Date.now() + d * DAY).toISOString();

const subscriber = () => ({
  user: { id: 'user-1', email: 'user-1@teste.com' },
  trial: { has_active_subscription: true },
});

function mockStatus(subscription: unknown) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ subscription }),
  }) as unknown as typeof fetch;
}

describe('daysUntil', () => {
  const now = new Date('2026-11-05T12:00:00Z');
  it('arredonda para cima os dias que faltam', () => {
    expect(daysUntil('2026-11-08T11:00:00Z', now)).toBe(3);
  });
  it('nunca fica negativo', () => {
    expect(daysUntil('2026-11-01T00:00:00Z', now)).toBe(0);
  });
});

describe('PixExpiryBanner', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue(subscriber());
  });

  it('avisa quando o acesso via Pix acaba em poucos dias', async () => {
    mockStatus({ ends_at: inDays(3), auto_renew: false });
    render(<PixExpiryBanner />);
    expect(await screen.findByText(/acesso pago com Pix acaba/i)).toBeInTheDocument();
    expect(screen.getByText(/em 3 dias/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /renovar agora/i })).toHaveAttribute('href', '/assinar');
  });

  it('avisa cartão com a renovação automática desligada', async () => {
    mockStatus({ ends_at: inDays(2), auto_renew: false, gateway: 'stripe' });
    render(<PixExpiryBanner />);
    expect(await screen.findByText(/renovação automática está desligada/i)).toBeInTheDocument();
    expect(screen.queryByText(/pago com Pix/i)).not.toBeInTheDocument();
  });

  it('não avisa quando ainda faltam muitos dias', async () => {
    mockStatus({ ends_at: inDays(20), auto_renew: false });
    const { container } = render(<PixExpiryBanner />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('não avisa assinatura com renovação automática (cartão)', async () => {
    mockStatus({ ends_at: inDays(2), auto_renew: true });
    const { container } = render(<PixExpiryBanner />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('não consulta nada para quem está no plano gratuito', () => {
    mockUseAuth.mockReturnValue({ ...subscriber(), trial: { has_active_subscription: false } });
    global.fetch = jest.fn() as unknown as typeof fetch;
    const { container } = render(<PixExpiryBanner />);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
