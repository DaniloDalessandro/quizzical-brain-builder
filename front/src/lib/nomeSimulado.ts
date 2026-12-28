/**
 * Nome curto do simulado para cards e listas.
 *
 * Simulado criado a partir de edital recebe como título o nome completo do
 * concurso ("ÓRGÃO - III CONCURSO PÚBLICO PARA O PROVIMENTO DE..."). Nesse caso
 * basta o órgão. Título escrito à mão, sem o órgão no nome, é mantido para não
 * deixar simulados diferentes com o mesmo nome.
 */
interface SimuladoComNome {
  title: string;
  orgao?: string | null;
}

const normaliza = (t: string) =>
  t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

const NOME_DE_CONCURSO = /\b(concurso|processo seletivo|selecao publica|edital)\b/;

export function nomeSimulado({ title, orgao }: SimuladoComNome): string {
  const nomeOrgao = orgao?.trim();
  if (nomeOrgao) {
    const t = normaliza(title);
    const o = normaliza(nomeOrgao);
    if (t.startsWith(o) || (t.includes(o) && NOME_DE_CONCURSO.test(t))) return nomeOrgao;
  }
  const limpo = title
    .replace(/\s*[-–]?\s*Edital\b.*?\d+\/\d+.*/i, '')
    .replace(/\s*[-–]+\s*$/, '')
    .trim();
  return limpo || title;
}
