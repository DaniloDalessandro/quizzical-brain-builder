/**
 * wsBase(): endereco dos WebSockets do quiz ao vivo.
 * Em HML/PROD o build sai com NEXT_PUBLIC_API_URL vazio; o socket tem de usar
 * o dominio da pagina (e nunca localhost:8000, como acontecia na v1.9.0).
 */
describe('wsBase', () => {
  const original = process.env.NEXT_PUBLIC_API_URL;
  afterEach(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = original;
    jest.resetModules();
  });

  const load = () => require('@/lib/api').wsBase as () => string;

  it('usa o dominio da pagina quando NEXT_PUBLIC_API_URL esta vazio', () => {
    process.env.NEXT_PUBLIC_API_URL = '';
    expect(load()()).toBe(`ws://${window.location.host}`);
  });

  it('usa o dominio da pagina quando NEXT_PUBLIC_API_URL nao existe', () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    expect(load()()).toBe(`ws://${window.location.host}`);
  });

  it('troca http por ws e tira o /api quando a URL e absoluta (dev local)', () => {
    process.env.NEXT_PUBLIC_API_URL = 'http://localhost:8000/api';
    expect(load()()).toBe('ws://localhost:8000');
  });

  it('troca https por wss', () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.exemplo.com/api/';
    expect(load()()).toBe('wss://api.exemplo.com');
  });
});
