import { nomeSimulado } from '@/lib/nomeSimulado';

const DPE = 'DEFENSORIA PÚBLICA DO ESTADO DO RIO GRANDE DO NORTE';

describe('nomeSimulado', () => {
  it('mostra só o órgão quando o título é o nome completo do concurso', () => {
    expect(nomeSimulado({ title: `${DPE} - III CONCURSO PÚBLICO PARA O PROVIMENTO DE VAGAS`, orgao: DPE })).toBe(DPE);
  });

  it('ignora acento e caixa ao comparar com o órgão', () => {
    expect(nomeSimulado({ title: 'Defensoria Publica do Estado do Rio Grande do Norte - Concurso', orgao: DPE })).toBe(DPE);
  });

  it('reconhece o órgão no meio do nome do concurso', () => {
    expect(nomeSimulado({ title: 'CONCURSO PÚBLICO DA PREFEITURA DE PAULÍNIA', orgao: 'PREFEITURA DE PAULÍNIA' }))
      .toBe('PREFEITURA DE PAULÍNIA');
  });

  it('mantém o título escrito à mão', () => {
    expect(nomeSimulado({ title: 'SIMULADO 2 DE PORTUGUÊS', orgao: DPE })).toBe('SIMULADO 2 DE PORTUGUÊS');
    expect(nomeSimulado({ title: 'ENEM 2025 - DIA 1', orgao: 'INEP' })).toBe('ENEM 2025 - DIA 1');
  });

  it('sem órgão, só remove o número do edital', () => {
    expect(nomeSimulado({ title: 'PREFEITURA X - Edital nº 001/2026', orgao: '' })).toBe('PREFEITURA X');
    expect(nomeSimulado({ title: 'Edital 001/2026', orgao: null })).toBe('Edital 001/2026');
  });
});
