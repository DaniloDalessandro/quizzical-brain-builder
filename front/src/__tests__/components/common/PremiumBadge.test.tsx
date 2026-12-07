import { render, screen } from '@testing-library/react';
import { PremiumBadge, premiumTooltip } from '@/components/common/PremiumBadge';

describe('premiumTooltip', () => {
  it('mostra plano, forma de pagamento e data de fim', () => {
    const txt = premiumTooltip({ plan: 'monthly', gateway: 'stripe', ends_at: '2026-12-06T12:00:00Z' });
    expect(txt).toContain('Plano Mensal');
    expect(txt).toContain('cartão');
    expect(txt).toMatch(/até \d{2}\/12\/2026/);
  });

  it('identifica Pix e app', () => {
    expect(premiumTooltip({ plan: 'quarterly', gateway: 'stripe_pix', ends_at: null })).toContain('Pix');
    expect(premiumTooltip({ plan: 'yearly', gateway: 'google_play', ends_at: null })).toContain('Google Play');
  });

  it('não mostra data no vitalício (fim em 2099)', () => {
    expect(premiumTooltip({ plan: 'lifetime', gateway: 'google_play', ends_at: '2099-12-31T00:00:00Z' }))
      .not.toContain('até');
  });

  it('sem informação, texto genérico', () => {
    expect(premiumTooltip(null)).toBe('Assinante premium');
  });
});

describe('PremiumBadge', () => {
  it('renderiza o selo com o detalhe no title', () => {
    render(<PremiumBadge info={{ plan: 'monthly', gateway: 'stripe', ends_at: '2026-12-06T12:00:00Z' }} />);
    const badge = screen.getByText('Premium');
    expect(badge).toBeInTheDocument();
    expect(badge.closest('span')).toHaveAttribute('title', expect.stringContaining('Plano Mensal'));
  });
});
