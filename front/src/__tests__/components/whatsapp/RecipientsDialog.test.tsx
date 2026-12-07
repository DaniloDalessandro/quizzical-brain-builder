import { fireEvent, render, screen, within } from '@testing-library/react';
import { RecipientsDialog, summarizeRecipients, type Recipient } from '@/components/whatsapp/RecipientsDialog';

const USERS: Recipient[] = [
  { id: '1', name: 'Ana Premium', email: 'ana@t.com', whatsapp: '5598900000001', category: 'premium', premium: true },
  { id: '2', name: 'Bruno Premium', email: 'bruno@t.com', whatsapp: '5598900000002', category: 'premium', premium: true },
  { id: '3', name: 'Carla Comum', email: 'carla@t.com', whatsapp: '5598900000003', category: 'comum' },
  { id: '4', name: 'Davi Admin', email: 'davi@t.com', whatsapp: '5598900000004', category: 'admin', is_admin: true },
];

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => USERS }) as unknown as typeof fetch;
});

function setup(selected: Recipient[] = []) {
  const onConfirm = jest.fn();
  const onOpenChange = jest.fn();
  render(<RecipientsDialog open selected={selected} onConfirm={onConfirm} onOpenChange={onOpenChange} />);
  return { onConfirm, onOpenChange };
}

const ids = (users: Recipient[]) => users.map(u => u.id).sort();

describe('RecipientsDialog', () => {
  it('lista todos os usuários com as contagens por tipo', async () => {
    setup();
    expect(await screen.findByText('Ana Premium')).toBeInTheDocument();
    expect(screen.getByText('Davi Admin')).toBeInTheDocument();
    const premiumTab = screen.getByRole('tab', { name: /premium/i });
    expect(within(premiumTab).getByText('2')).toBeInTheDocument();
  });

  it('marca todos os premium de uma vez', async () => {
    const { onConfirm } = setup();
    await screen.findByText('Ana Premium');
    fireEvent.click(screen.getByRole('tab', { name: /premium/i }));
    expect(screen.queryByText('Carla Comum')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /marcar todos premium/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(ids(onConfirm.mock.calls[0][0])).toEqual(['1', '2']);
  });

  it('mistura grupo inteiro com seleção um a um de outra classe', async () => {
    const { onConfirm } = setup();
    await screen.findByText('Ana Premium');
    fireEvent.click(screen.getByRole('tab', { name: /premium/i }));
    fireEvent.click(screen.getByRole('button', { name: /marcar todos premium/i }));
    fireEvent.click(screen.getByRole('tab', { name: /admins/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /davi admin/i }));
    expect(screen.getByTestId('draft-count')).toHaveTextContent('3');
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(ids(onConfirm.mock.calls[0][0])).toEqual(['1', '2', '4']);
  });

  it('desmarcar o filtro tira só os do filtro', async () => {
    const { onConfirm } = setup([USERS[2]]);
    await screen.findByText('Ana Premium');
    fireEvent.click(screen.getByRole('tab', { name: /premium/i }));
    fireEvent.click(screen.getByRole('button', { name: /marcar todos premium/i }));
    fireEvent.click(screen.getByRole('button', { name: /desmarcar todos premium/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(ids(onConfirm.mock.calls[0][0])).toEqual(['3']);
  });

  it('busca por nome', async () => {
    setup();
    await screen.findByText('Ana Premium');
    fireEvent.change(screen.getByLabelText('Buscar usuários'), { target: { value: 'carla' } });
    expect(screen.getByText('Carla Comum')).toBeInTheDocument();
    expect(screen.queryByText('Ana Premium')).not.toBeInTheDocument();
  });

  it('cancelar não altera a seleção', async () => {
    const { onConfirm, onOpenChange } = setup();
    await screen.findByText('Ana Premium');
    fireEvent.click(screen.getByRole('checkbox', { name: /ana premium/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('summarizeRecipients', () => {
  it('resume por tipo', () => {
    expect(summarizeRecipients(USERS)).toBe('2 Premium · 1 Comum · 1 Admin');
  });
});
