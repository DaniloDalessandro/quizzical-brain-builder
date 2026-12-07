import { render, screen } from '@testing-library/react';
import { AdminGuard } from '@/components/admin/AdminGuard';

// Mock next/navigation
const mockPush = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

// Mock useAuth
const mockUseAuth = jest.fn();
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// Mock Layout to simplify rendering
jest.mock('@/components/layout/Layout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="layout">{children}</div>,
}));

describe('AdminGuard', () => {
  it('renders nothing while loading', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false, loading: true });
    const { container } = render(
      <AdminGuard>
        <div>Admin content</div>
      </AdminGuard>
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders children for admin user', () => {
    mockUseAuth.mockReturnValue({ isAdmin: true, loading: false });
    render(
      <AdminGuard>
        <div>Secret admin content</div>
      </AdminGuard>
    );
    expect(screen.getByText('Secret admin content')).toBeInTheDocument();
  });

  it('renders access denied card for non-admin', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false, loading: false });
    render(
      <AdminGuard>
        <div>Should not see this</div>
      </AdminGuard>
    );
    expect(screen.queryByText('Should not see this')).not.toBeInTheDocument();
    expect(screen.getByText(/não possui permissão/i)).toBeInTheDocument();
  });

  it('shows a back button on access denied', () => {
    mockUseAuth.mockReturnValue({ isAdmin: false, loading: false });
    render(
      <AdminGuard>
        <div>content</div>
      </AdminGuard>
    );
    expect(screen.getByRole('button', { name: /voltar/i })).toBeInTheDocument();
  });
});
