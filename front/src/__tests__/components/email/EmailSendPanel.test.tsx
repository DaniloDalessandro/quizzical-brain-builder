import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { EmailSendPanel } from '@/components/email/EmailSendPanel';

jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const USERS = [
  { id: '1', email: 'ana@example.com', is_active: true, profile: { full_name: 'Ana Premium' }, premium: { plan: 'monthly' }, roles: ['participant'] },
  { id: '2', email: 'admin@example.com', is_active: true, profile: null, premium: null, roles: ['admin'] },
  { id: '3', email: 'inativo@example.com', is_active: false, profile: null, roles: [] },
];
const fetchMock = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  fetchMock.mockImplementation(() => Promise.resolve({ ok: true, json: async () => USERS }));
  global.fetch = fetchMock as unknown as typeof fetch;
});

async function selectPremium() {
  fireEvent.click(screen.getByRole('button', { name: 'Selecionar destinatários' }));
  await screen.findByText('Ana Premium');
  fireEvent.click(screen.getByRole('tab', { name: /premium/i }));
  fireEvent.click(screen.getByRole('button', { name: /marcar todos premium/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Concluir' }));
}

describe('EmailSendPanel', () => {
  it('seleciona usuários por categoria mesmo sem WhatsApp e permite cancelar alterações', async () => {
    render(<EmailSendPanel />);
    await selectPremium();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/accounts/users/'), { credentials: 'include' });
    expect(screen.getByText('1 usuário selecionado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Alterar destinatários' }));
    expect(screen.queryByText('inativo@example.com')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /admins/i }));
    fireEvent.click(screen.getByRole('button', { name: /marcar todos admins/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByText('1 usuário selecionado')).toBeInTheDocument();
  });

  it('envia o corpo completo com título como assunto e HTML escapado igual à prévia', async () => {
    render(<EmailSendPanel />);
    await selectPremium();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Novidades da semana' } });
    const body = 'Olá <pessoal> & equipe!\nhttps://example.com';
    fireEvent.change(screen.getByLabelText('Corpo do e-mail'), { target: { value: body } });
    const preview = screen.getByTitle('Preview do comunicado').getAttribute('srcdoc');
    expect(preview).toContain('Olá &lt;pessoal&gt; &amp; equipe!');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar e-mail' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const request = fetchMock.mock.calls.find(([url]) => url.includes('/emails/send/'));
    expect(JSON.parse(request[1].body)).toEqual({
      to: ['ana@example.com'], subject: 'Novidades da semana', html: preview, text: body,
    });
    expect(screen.getByRole('button', { name: 'Enviar e-mail' })).toBeDisabled();
  });

  it('exige destinatários, título e corpo preenchidos e mantém o rascunho quando o envio falha', async () => {
    render(<EmailSendPanel />);
    const send = screen.getByRole('button', { name: 'Enviar e-mail' });
    expect(send).toBeDisabled();
    await selectPremium();
    fireEvent.change(screen.getByLabelText('Corpo do e-mail'), { target: { value: '  \n  ' } });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Corpo do e-mail'), { target: { value: 'Meu comunicado' } });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: '   ' } });
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Aviso importante' } });
    fetchMock.mockResolvedValueOnce({ ok: false });
    fireEvent.click(send);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Erro ao enviar e-mail'));
    expect(screen.getByLabelText('Título')).toHaveValue('Aviso importante');
    expect(screen.getByLabelText('Corpo do e-mail')).toHaveValue('Meu comunicado');
    expect(screen.getByText('1 usuário selecionado')).toBeInTheDocument();
    expect(send).toBeEnabled();
  });
});
