import { render, screen } from '@testing-library/react';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';

describe('AdminPageHeader', () => {
  it('renders title and description', () => {
    render(
      <AdminPageHeader
        icon={<span data-testid="icon" />}
        title="Disciplinas"
        description="Gerencie as disciplinas do sistema"
      />
    );
    expect(screen.getByRole('heading', { name: 'Disciplinas' })).toBeInTheDocument();
    expect(screen.getByText('Gerencie as disciplinas do sistema')).toBeInTheDocument();
  });

  it('renders icon', () => {
    render(
      <AdminPageHeader
        icon={<span data-testid="test-icon" />}
        title="Title"
        description="Desc"
      />
    );
    expect(screen.getByTestId('test-icon')).toBeInTheDocument();
  });

  it('renders action when provided', () => {
    render(
      <AdminPageHeader
        icon={<span />}
        title="Title"
        description="Desc"
        action={<button>Nova Disciplina</button>}
      />
    );
    expect(screen.getByRole('button', { name: 'Nova Disciplina' })).toBeInTheDocument();
  });

  it('does not render action container when no action provided', () => {
    render(
      <AdminPageHeader icon={<span />} title="Title" description="Desc" />
    );
    // No extra div.shrink-0 wrapper should be present (action is undefined)
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
