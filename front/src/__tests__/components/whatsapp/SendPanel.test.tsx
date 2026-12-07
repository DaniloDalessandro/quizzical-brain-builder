import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { SendPanel } from '@/components/whatsapp/SendPanel';

jest.mock('sonner', () => ({ toast: Object.assign(jest.fn(), { error: jest.fn() }) }));

const fetchMock = jest.fn();

beforeAll(() => {
  // jsdom não implementa object URLs.
  global.URL.createObjectURL = jest.fn(() => 'blob:preview');
  global.URL.revokeObjectURL = jest.fn();
});

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string) => {
    if (url.includes('/whatsapp/media/')) {
      return Promise.resolve({ ok: true, json: async () => ({ id: 'media-1' }) });
    }
    return Promise.resolve({ ok: true, json: async () => [] });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

const textarea = () => screen.getByLabelText(/mensagem/i, { selector: 'textarea' }) as HTMLTextAreaElement;

describe('SendPanel — mensagem', () => {
  it('não tem mais o campo separado de link', () => {
    render(<SendPanel />);
    expect(screen.queryByPlaceholderText('https://exemplo.com')).not.toBeInTheDocument();
  });

  it('texto longo sem espaço quebra dentro do balão da prévia', () => {
    render(<SendPanel />);
    fireEvent.change(textarea(), { target: { value: 'a'.repeat(200) } });
    const preview = screen.getByTestId('wa-preview');
    const p = within(preview).getByText('a'.repeat(200)).closest('p');
    expect(p?.className).toContain('[overflow-wrap:anywhere]');
  });

  it('link no meio do texto aparece clicável na prévia', () => {
    render(<SendPanel />);
    fireEvent.change(textarea(), { target: { value: 'Acesse https://nexusimulator.com hoje' } });
    const link = within(screen.getByTestId('wa-preview')).getByRole('link', { name: 'https://nexusimulator.com' });
    expect(link).toHaveAttribute('href', 'https://nexusimulator.com');
  });

  it('inserir link pelo botão coloca a URL no texto', async () => {
    render(<SendPanel />);
    fireEvent.change(textarea(), { target: { value: 'Veja' } });
    fireEvent.click(screen.getByRole('button', { name: /link/i }));
    fireEvent.change(await screen.findByLabelText(/inserir link/i), { target: { value: 'nexusimulator.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Inserir' }));
    expect(textarea().value).toBe('Veja https://nexusimulator.com');
  });

  it('anexar imagem insere o marcador e mostra a imagem na prévia', async () => {
    render(<SendPanel />);
    fireEvent.change(textarea(), { target: { value: 'Olá' } });
    const file = new File(['x'], 'foto.png', { type: 'image/png' });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Anexar imagem'), { target: { files: [file] } });
    });
    expect(textarea().value).toBe('Olá\n[imagem 1]');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/whatsapp/media/'), expect.anything()));
    expect(within(screen.getByTestId('wa-preview')).getByAltText('foto.png')).toBeInTheDocument();
  });

  it('remover a imagem tira o marcador do texto', async () => {
    render(<SendPanel />);
    const file = new File(['x'], 'foto.png', { type: 'image/png' });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Anexar imagem'), { target: { files: [file] } });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Remover [imagem 1]' }));
    expect(textarea().value).not.toContain('[imagem 1]');
  });
});
