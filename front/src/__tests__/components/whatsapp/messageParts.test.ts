import {
  buildMessageParts, insertAt, normalizeUrl, splitLinks, usedImageNumbers,
} from '@/components/whatsapp/messageParts';

describe('buildMessageParts', () => {
  it('texto sem imagem vira uma parte só', () => {
    expect(buildMessageParts('  Oi https://x.com  ', new Set())).toEqual([{ type: 'text', text: 'Oi https://x.com' }]);
  });

  it('uma imagem no meio: vai tudo numa mensagem só, com o texto inteiro como legenda', () => {
    const parts = buildMessageParts('Olá!\n[imagem 1]\nVeja: https://x.com', new Set(['1']));
    expect(parts).toEqual([
      { type: 'image', n: '1', caption: 'Olá!\n\nVeja: https://x.com' },
    ]);
  });

  it('imagem no fim também vai junto com o texto', () => {
    expect(buildMessageParts('Texto todo\n[imagem 1]', new Set(['1']))).toEqual([
      { type: 'image', n: '1', caption: 'Texto todo' },
    ]);
  });

  it('várias imagens: uma mensagem por imagem, texto inicial na primeira', () => {
    const parts = buildMessageParts('Início [imagem 2] A [imagem 1] B', new Set(['1', '2']));
    expect(parts.map(p => (p.type === 'image' ? `${p.n}:${p.caption}` : p.text))).toEqual(['2:Início\n\nA', '1:B']);
  });

  it('legenda acima do limite vai como texto separado', () => {
    const longo = 'x'.repeat(4100);
    expect(buildMessageParts(`[imagem 1] ${longo}`, new Set(['1']))).toEqual([
      { type: 'image', n: '1', caption: '' },
      { type: 'text', text: longo },
    ]);
  });

  it('marcador sem imagem é tratado como texto', () => {
    expect(buildMessageParts('Oi [imagem 9] tchau', new Set())).toEqual([{ type: 'text', text: 'Oi\n\ntchau' }]);
  });
});

describe('utilitários', () => {
  it('acha os números dos marcadores', () => {
    expect(usedImageNumbers('a [imagem 3] b [IMAGEM 1]')).toEqual(['3', '1']);
  });

  it('separa links do texto', () => {
    expect(splitLinks('veja https://a.com/x e pronto')).toEqual([
      { text: 'veja ' }, { text: 'https://a.com/x', href: 'https://a.com/x' }, { text: ' e pronto' },
    ]);
  });

  it('normaliza URL digitada', () => {
    expect(normalizeUrl('nexusimulator.com')).toBe('https://nexusimulator.com');
    expect(normalizeUrl('http://a.com')).toBe('http://a.com');
    expect(normalizeUrl('não é link')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
  });

  it('insere no cursor com espaço em volta', () => {
    expect(insertAt('Olá mundo', 3, 3, 'https://a.com')).toEqual({ value: 'Olá https://a.com mundo', caret: 17 });
    expect(insertAt('Olá', 3, 3, '[imagem 1]', true)).toEqual({ value: 'Olá\n[imagem 1]', caret: 14 });
  });
});
