import { render, screen } from '@testing-library/react';
import { UserAvatar } from '@/components/common/UserAvatar';

describe('UserAvatar', () => {
  it('assinante Premium ganha o anel dourado', () => {
    render(<UserAvatar name="Ana" premium />);
    const img = screen.getByRole('img', { name: 'Ana' });
    expect(img).toHaveClass('ring-amber-400');
    expect(img).toHaveAttribute('title', 'Ana · Premium');
  });

  it('usuário comum não tem o anel dourado', () => {
    render(<UserAvatar name="Bia" ring />);
    const img = screen.getByRole('img', { name: 'Bia' });
    expect(img).not.toHaveClass('ring-amber-400');
    expect(img).toHaveClass('ring-2');
    expect(img).not.toHaveAttribute('title');
  });
});
