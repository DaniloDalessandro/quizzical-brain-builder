'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Layout from '@/components/layout/Layout';
import { useAuth } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from '@/components/ui/accordion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  HelpCircle, Brain, Play, UserPlus, Sparkles, BarChart2,
  Bell, CheckCircle, Mail, Trophy, Search, ExternalLink,
  Plus, FileQuestion, UserCog, Layers,
  AlertTriangle, CheckCircle2, XCircle, Lightbulb,
  ShieldCheck, Info, BookOpen, MessageSquareMore, FileText, Megaphone, Send,
  Archive, GraduationCap, Zap, Ticket,
} from 'lucide-react';

/* ══════════════════════════════════════════════════════════════════════════
   DATA
══════════════════════════════════════════════════════════════════════════ */

interface Section {
  id: string;
  icon: typeof Brain;
  color: string;
  bg: string;
  border: string;
  title: string;
  badge?: string;
  steps: { title: string; desc: string }[];
}

const PARTICIPANT_SECTIONS: Section[] = [
  {
    id: 'participar',
    icon: Play,
    color: 'text-primary',
    bg: 'bg-primary/10',
    border: 'border-primary/20',
    title: 'Participar de um simulado',
    steps: [
      { title: 'Tenha um plano ativo', desc: 'Simulados fazem parte do Premium, inclusive quando você é convidado. No plano gratuito você usa os quizzes ao vivo.' },
      { title: 'Encontre o simulado', desc: 'Em "Início", a seção "Simulados Disponíveis" mostra os públicos. Os que você criou ou adicionou ficam em "Quizzes & Simulados" → "Meus Simulados".' },
      { title: 'Clique em "Participar"', desc: 'Confira cargo, banca, número de questões, pontuação, tempo limite e tentativas. Depois clique em "Confirmar participação".' },
      { title: 'Responda às questões', desc: 'Avance e volte quando quiser. Cada resposta é salva assim que você marca a alternativa.' },
      { title: 'Finalize e veja o gabarito', desc: 'Ao finalizar, você vê a nota e pode abrir o gabarito comentado. Se ainda houver tentativas, dá para refazer.' },
    ],
  },
  {
    id: 'criar',
    icon: Brain,
    color: 'text-accent',
    bg: 'bg-accent/10',
    border: 'border-accent/20',
    title: 'Criar e gerenciar simulados',
    steps: [
      { title: 'Abra "Meus Simulados"', desc: 'Use "Criar Simulado com IA" para montar a partir do edital ou "Criar Simulado" para montar você mesmo.' },
      { title: 'Preencha as informações', desc: 'Nome, período, tentativas, visibilidade, tempo limite e pontuação: padrão ou negativa (CESPE), em que cada erro tira pontos.' },
      { title: 'Escolha tipo, banca e disciplinas', desc: 'Defina quantas questões quer de cada disciplina. O sistema sorteia questões do tipo e da banca escolhidos, da NEXUS e sem banca.' },
      { title: 'Desempate e localidades', desc: 'São etapas opcionais. Sem critério de desempate, vale a ordem de chegada.' },
      { title: 'Revise e crie', desc: 'O sistema confere se há questões suficientes. O simulado já nasce publicado, com link para compartilhar.' },
      { title: 'Gerencie pelo menu do card (⋮)', desc: 'Nele você edita, compartilha, baixa em PDF, convida, despublica, encerra, arquiva ou exclui.' },
    ],
  },
  {
    id: 'convidar',
    icon: UserPlus,
    color: 'text-green-500',
    bg: 'bg-green-500/10',
    border: 'border-green-500/20',
    title: 'Convidar participantes',
    steps: [
      { title: 'Abra o menu do simulado (⋮)', desc: 'No card do simulado, clique nos três pontos e escolha "Convites".' },
      { title: 'Busque por nome ou e-mail', desc: 'Dá para convidar várias pessoas de uma vez. Quem ainda não tem conta também pode: digite o e-mail dela.' },
      { title: 'Envie os convites', desc: 'Quem tem conta recebe notificação e e-mail. Quem não tem recebe um e-mail com o link para se cadastrar.' },
      { title: 'Acompanhe as respostas', desc: 'Em "Editais & Convites" → "Convites" você vê os pendentes, aceitos, recusados e expirados.' },
      { title: 'O convite vale 72 horas', desc: 'Sem resposta nesse prazo, ele expira.' },
    ],
  },
  {
    id: 'plano-estudos',
    icon: GraduationCap,
    color: 'text-violet-500',
    bg: 'bg-violet-500/10',
    border: 'border-violet-500/20',
    title: 'Gerar Plano de Estudos com IA',
    badge: 'IA',
    steps: [
      { title: 'Comece por "Meus Simulados"', desc: 'Clique em "Gerar Plano com IA" para usar um edital ou, no menu (⋮) de um simulado, em "Gerar Plano de Estudos" para usar as disciplinas dele.' },
      { title: 'Envie o edital', desc: 'Envie o PDF do concurso. A IA identifica os cargos e o conteúdo programático.' },
      { title: 'Escolha o cargo', desc: 'Selecione o cargo desejado e clique em "Gerar Plano de Estudos".' },
      { title: 'Veja o plano', desc: 'Ele traz as disciplinas com prioridade, tópicos e carga horária, além da estratégia de estudo.' },
      { title: 'Baixe ou compartilhe', desc: 'Salve o plano em PDF ou copie o link para compartilhar.' },
    ],
  },
  {
    id: 'ia',
    icon: Sparkles,
    color: 'text-yellow-500',
    bg: 'bg-yellow-500/10',
    border: 'border-yellow-500/20',
    title: 'Criar simulado com IA pelo edital',
    badge: 'IA',
    steps: [
      { title: 'Clique em "Criar Simulado com IA"', desc: 'Envie o edital em PDF. Anexos e retificações podem ir juntos: a retificação vale mais que o edital original.' },
      { title: 'Escolha o cargo', desc: 'A IA lista os cargos do edital. O simulado segue as disciplinas e o número de questões da prova desse cargo.' },
      { title: 'Ajuste as opções', desc: 'Defina visibilidade, período, modalidade de participação, localidade, tentativas e tempo. Dá para usar o tempo da prova do edital.' },
      { title: 'De onde vêm as questões', desc: 'Primeiro entram as do banco, da banca do edital e da NEXUS. A IA gera as que faltarem, no estilo da banca.' },
      { title: 'Conhecimentos Específicos', desc: 'O bloco é montado com as matérias do seu cargo, para não trazer questão de outro cargo.' },
    ],
  },
  {
    id: 'desempenho',
    icon: BarChart2,
    color: 'text-purple-500',
    bg: 'bg-purple-500/10',
    border: 'border-purple-500/20',
    title: 'Ver desempenho e gabarito',
    steps: [
      { title: 'Abra o menu do card (⋮)', desc: 'Em "Meus Simulados", cada card tem as opções "Gabarito", "Ver Ranking" e "Feedback Inteligente".' },
      { title: 'Gabarito comentado', desc: 'Mostra cada questão com a sua resposta, a alternativa correta e o comentário. O mapa de questões ajuda a ir direto aos erros.' },
      { title: 'Ranking', desc: 'Mostra a sua posição entre os participantes do simulado.' },
      { title: 'Feedback Inteligente', desc: 'O Prof. Tito Gabarito analisa o seu resultado: diagnóstico, pontos fortes, pontos críticos, o que estudar e plano de ação.' },
      { title: 'Baixe a análise em PDF', desc: 'Na tela da análise, clique em "PDF" para salvar o relatório.' },
    ],
  },
  {
    id: 'editais',
    icon: FileText,
    color: 'text-indigo-500',
    bg: 'bg-indigo-500/10',
    border: 'border-indigo-500/20',
    title: 'Analisar editais com IA',
    badge: 'IA',
    steps: [
      { title: 'Abra "Editais"', desc: 'No menu, vá em "Editais & Convites" → "Editais".' },
      { title: 'Envie os arquivos', desc: 'Só PDF, até 50 MB cada. Você pode enviar o edital e as retificações juntos.' },
      { title: 'Clique em "Analisar com IA"', desc: 'A IA identifica cargos, salários, requisitos e localidades e compara com o seu perfil.' },
      { title: 'Mantenha o perfil completo', desc: 'Formação e cidade ajudam a mostrar os cargos compatíveis e a distância até o local das vagas.' },
      { title: 'Tire dúvidas no chat', desc: 'Pergunte sobre disciplinas, cronograma, requisitos e inscrição. Também dá para gerar um simulado para o cargo.' },
    ],
  },
  {
    id: 'quiz-ao-vivo',
    icon: Zap,
    color: 'text-rose-500',
    bg: 'bg-rose-500/10',
    border: 'border-rose-500/20',
    title: 'Quiz ao Vivo',
    badge: 'Grátis',
    steps: [
      { title: 'Abra "Meus Quizzes"', desc: 'No menu, vá em "Quizzes & Simulados" → "Meus Quizzes". Os quizzes estão no plano gratuito.' },
      { title: 'Entre com o PIN', desc: 'Clique em "Ingressar com Código" e digite os 6 números que o organizador passou.' },
      { title: 'Aguarde na sala', desc: 'O organizador inicia a partida. Se ela já começou, você ainda pode entrar.' },
      { title: 'Responda às questões', desc: 'Cada acerto vale 1 ponto. No modo "Aguardar o tempo", o acerto mais rápido de cada questão ganha mais 0,5.' },
      { title: 'Veja o ranking final', desc: 'Ele mostra pontos, acertos, erros, bônus e tempo. Depois, fica disponível em "Meus Quizzes".' },
    ],
  },
  {
    id: 'notificacoes',
    icon: Bell,
    color: 'text-orange-500',
    bg: 'bg-orange-500/10',
    border: 'border-orange-500/20',
    title: 'Notificações e convites',
    steps: [
      { title: 'Sino no menu', desc: 'O sino no topo mostra quantas notificações não lidas você tem. Clique para ver um resumo ou abrir a lista completa.' },
      { title: 'O que você recebe', desc: 'Convites e respostas, simulado encerrando em 72h e 24h, queda no ranking, dicas do agente de desempenho e avisos do Premium.' },
      { title: 'Responder convites', desc: 'Em "Editais & Convites" → "Convites", aceite ou recuse. O convite expira em 72 horas.' },
      { title: 'Organizar', desc: 'Filtre por lidas e não lidas ou use "Marcar tudo como lido".' },
    ],
  },
  {
    id: 'premium',
    icon: Ticket,
    color: 'text-amber-500',
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/20',
    title: 'Premium e vouchers',
    steps: [
      { title: 'O que o Premium libera', desc: 'Simulados, plano de estudos e os recursos de IA para estudar. Os quizzes ao vivo continuam grátis.' },
      { title: 'Formas de pagamento', desc: 'No cartão, a assinatura renova sozinha até você cancelar. No Pix, você paga o período uma vez, sem renovação automática.' },
      { title: 'Tem um voucher?', desc: 'Abra o menu do seu perfil, clique em "Inserir voucher" e digite o código. Cada código só pode ser usado uma vez.' },
      { title: 'Perto do fim', desc: 'Quando o plano não vai renovar, você recebe avisos antes do vencimento.' },
    ],
  },
];

const ADMIN_GUIDES = [
  {
    id: 'criar-simulado',
    category: 'Simulados',
    categoryColor: 'text-blue-600 dark:text-blue-400',
    categoryBg: 'bg-blue-500/10',
    icon: Plus,
    title: 'Como criar um simulado',
    href: '/simulados/criar',
    hrefLabel: 'Ir para Criar Simulado',
    steps: [
      { label: 'Em "Quizzes & Simulados" → "Meus Simulados", clique em "Criar Simulado".', note: null },
      { label: 'Preencha nome, período, tentativas, visibilidade, tempo limite, máximo de participantes e pontuação.', note: 'Em "Negativa (CESPE)", cada erro tira pontos.' },
      { label: 'Selecione o tipo e a banca e informe cargo, órgão e número do edital.', note: null },
      { label: 'Adicione as disciplinas e a quantidade de questões de cada uma.', note: 'Entram questões ativas do tipo escolhido, da banca selecionada, da NEXUS e sem banca.' },
      { label: 'Se quiser, defina os critérios de desempate e as localidades com vagas.', note: null },
      { label: 'Na revisão, confira se há perguntas suficientes e crie o simulado.', note: 'As questões são sorteadas na criação, e o simulado já nasce publicado. Para tirar do ar, use "Despublicar" no menu (⋮).' },
    ],
  },
  {
    id: 'criar-simulado-ia',
    category: 'Simulados',
    categoryColor: 'text-blue-600 dark:text-blue-400',
    categoryBg: 'bg-blue-500/10',
    icon: Sparkles,
    title: 'Como criar um simulado com IA pelo edital',
    href: '/meus-simulados',
    hrefLabel: 'Ir para Meus Simulados',
    steps: [
      { label: 'Em "Meus Simulados", clique em "Criar Simulado com IA" e envie o edital em PDF, com anexos e retificações.', note: null },
      { label: 'Escolha o cargo e ajuste visibilidade, período, modalidade, localidade, tentativas e tempo.', note: null },
      { label: 'A IA segue as disciplinas e o número de questões da prova do cargo.', note: 'Se o edital só informar o total por grupo, a divisão entre as disciplinas é estimada e o simulado avisa.' },
      { label: 'As questões vêm primeiro do banco, da banca do edital e da NEXUS. A IA gera as que faltarem.', note: 'A questão gerada entra no banco na matéria dela.' },
      { label: '"Conhecimentos Específicos" é dividido nas matérias do cargo, e cada uma tem a sua cota de questões.', note: null },
      { label: 'Atualidades usa só questões do banco, com prova dos últimos 2 anos.', note: 'Se não houver o suficiente, a geração para e informa quantas cadastrar.' },
    ],
  },
  {
    id: 'arquivar-simulado',
    category: 'Simulados',
    categoryColor: 'text-blue-600 dark:text-blue-400',
    categoryBg: 'bg-blue-500/10',
    icon: Archive,
    title: 'Como encerrar, arquivar ou excluir um simulado',
    href: null,
    hrefLabel: null,
    steps: [
      { label: 'No card do simulado, abra o menu (⋮).', note: null },
      { label: '"Despublicar" volta o simulado para rascunho. "Publicar" coloca no ar de novo.', note: null },
      { label: '"Encerrar agora" bloqueia novas participações.', note: null },
      { label: '"Arquivar" tira o simulado do ar e mantém os dados e as participações.', note: 'Não há botão para reativar na tela. Se precisar, fale com o suporte.' },
      { label: '"Excluir" remove o simulado da plataforma.', note: 'Não dá para desfazer pela tela. Na dúvida, prefira arquivar.' },
    ],
  },
  {
    id: 'convidar-participantes',
    category: 'Simulados',
    categoryColor: 'text-blue-600 dark:text-blue-400',
    categoryBg: 'bg-blue-500/10',
    icon: Mail,
    title: 'Como convidar participantes',
    href: null,
    hrefLabel: null,
    steps: [
      { label: 'No card do simulado, clique no menu (⋮) → "Convites".', note: null },
      { label: 'Busque por nome ou e-mail e selecione uma ou mais pessoas.', note: 'Quem não tem conta também pode ser convidado: digite o e-mail.' },
      { label: 'Envie os convites. Quem tem conta recebe notificação e e-mail; quem não tem recebe o link de cadastro.', note: null },
      { label: 'O convite vale 72 horas. Acompanhe o status em "Editais & Convites" → "Convites".', note: 'Para responder ao simulado, o convidado precisa ter o Premium ativo.' },
    ],
  },
  {
    id: 'ver-ranking',
    category: 'Simulados',
    categoryColor: 'text-blue-600 dark:text-blue-400',
    categoryBg: 'bg-blue-500/10',
    icon: Trophy,
    title: 'Como ver o ranking e exportar o simulado',
    href: null,
    hrefLabel: null,
    steps: [
      { label: 'No card do simulado, clique no menu (⋮) → "Ver Ranking" para ver a classificação.', note: 'Empates seguem os critérios definidos na criação.' },
      { label: 'Em "Baixar em PDF", o criador salva o simulado com o gabarito.', note: null },
      { label: 'Em "Feedback Inteligente", o participante vê a análise do próprio desempenho.', note: null },
    ],
  },
  {
    id: 'plano-estudos-admin',
    category: 'Simulados',
    categoryColor: 'text-blue-600 dark:text-blue-400',
    categoryBg: 'bg-blue-500/10',
    icon: GraduationCap,
    title: 'Como gerar um Plano de Estudos com IA',
    href: '/plano-estudos',
    hrefLabel: 'Ir para Plano de Estudos',
    steps: [
      { label: 'Em "Meus Simulados", clique em "Gerar Plano com IA" e envie o PDF do edital.', note: null },
      { label: 'Selecione o cargo e clique em "Gerar Plano de Estudos".', note: null },
      { label: 'Para usar um simulado pronto, abra o menu (⋮) dele → "Gerar Plano de Estudos".', note: 'Nesse caso não precisa de edital: valem as disciplinas do simulado.' },
      { label: 'Abra o plano para ver disciplinas, prioridades e horas. Dá para baixar em PDF ou compartilhar o link.', note: null },
    ],
  },
  {
    id: 'criar-quiz-ao-vivo',
    category: 'QuizAoVivo',
    categoryColor: 'text-rose-600 dark:text-rose-400',
    categoryBg: 'bg-rose-500/10',
    icon: Zap,
    title: 'Como criar um Quiz ao Vivo',
    href: '/meus-quizzes',
    hrefLabel: 'Ir para Meus Quizzes',
    steps: [
      { label: 'Em "Quizzes & Simulados" → "Meus Quizzes", clique em "Novo Quiz".', note: null },
      { label: 'Dê um nome e defina o tempo por pergunta, a quantidade de vencedores e o modo de avanço.', note: '"Aguardar o tempo" deixa a questão aberta até o fim. "Primeiro a responder" encerra na primeira resposta.' },
      { label: 'Escolha se você vai participar e se quer pausa entre as questões.', note: 'Com a pausa, é você quem avança para a próxima pergunta.' },
      { label: 'Selecione os conteúdos e a quantidade de questões de cada um.', note: null },
      { label: 'Se quiser, convide participantes. Os demais entram com o PIN de 6 números.', note: null },
      { label: 'Abra a sala, compartilhe o PIN e inicie a partida.', note: 'Dá para compartilhar por WhatsApp, Telegram, e-mail ou SMS.' },
    ],
  },
  {
    id: 'gerenciar-quiz-ao-vivo',
    category: 'QuizAoVivo',
    categoryColor: 'text-rose-600 dark:text-rose-400',
    categoryBg: 'bg-rose-500/10',
    icon: Trophy,
    title: 'Como ver resultados do Quiz ao Vivo',
    href: '/meus-quizzes',
    hrefLabel: 'Ir para Meus Quizzes',
    steps: [
      { label: 'Em "Meus Quizzes", abra o quiz finalizado e clique em "Ranking Final".', note: null },
      { label: 'O resultado mostra pontos, acertos, erros, questões sem resposta, bônus de velocidade e tempo.', note: 'Cada acerto vale 1 ponto. No modo "Aguardar o tempo", o acerto mais rápido ganha mais 0,5.' },
      { label: 'O ranking continua disponível depois que a partida termina.', note: null },
    ],
  },
  {
    id: 'criar-questao',
    category: 'Questoes',
    categoryColor: 'text-purple-600 dark:text-purple-400',
    categoryBg: 'bg-purple-500/10',
    icon: FileQuestion,
    title: 'Como criar uma questão manualmente',
    href: '/admin/perguntas',
    hrefLabel: 'Ir para o Banco de Perguntas',
    steps: [
      { label: 'Em "Início", abra "Perguntas" e clique em "Nova Pergunta".', note: null },
      { label: 'Digite o enunciado e escolha o formato: "Múltipla Escolha" ou "Verdadeiro / Falso".', note: 'O enunciado não pode repetir o de outra questão do banco.' },
      { label: 'Selecione o tipo, a disciplina e a banca. Concurso, ano e tags são opcionais.', note: 'Use a matéria da questão. "Conhecimentos Específicos" e "Conhecimentos Gerais" não são aceitos.' },
      { label: 'Preencha as alternativas e clique no círculo para marcar a correta.', note: 'O enunciado e cada alternativa podem ter imagem.' },
      { label: 'Salve. Se estiver ativa, a questão já pode entrar em novos simulados.', note: null },
    ],
  },
  {
    id: 'importar-planilha',
    category: 'Questoes',
    categoryColor: 'text-purple-600 dark:text-purple-400',
    categoryBg: 'bg-purple-500/10',
    icon: FileQuestion,
    title: 'Como importar questões por planilha ou JSON',
    href: '/admin/perguntas',
    hrefLabel: 'Ir para o Banco de Perguntas',
    steps: [
      { label: 'Em "Perguntas", clique em "Importar questões".', note: null },
      { label: 'Baixe o modelo .xlsx ou .json, apague os exemplos e preencha uma questão por linha.', note: 'Múltipla escolha aceita 4 ou 5 alternativas, todas diferentes. Com 4, deixe a alternativa_e vazia.' },
      { label: 'Na disciplina, informe a matéria da questão.', note: 'Linhas com "Conhecimentos Específicos" ou "Conhecimentos Gerais" voltam com erro.' },
      { label: 'Envie o arquivo (.xlsx, .csv ou .json) e confira a prévia. Nada é gravado nesta etapa.', note: 'Questões repetidas são sinalizadas e não entram de novo.' },
      { label: 'Se faltar disciplina, banca ou tag, corrija o arquivo ou ligue "Criar as que faltam".', note: null },
      { label: 'Confirme e baixe o relatório. Na aba "Histórico" dá para desfazer a importação.', note: 'Só dá para desfazer se nenhuma questão tiver sido respondida ou usada em simulado.' },
    ],
  },
  {
    id: 'importar-ia',
    category: 'Questoes',
    categoryColor: 'text-purple-600 dark:text-purple-400',
    categoryBg: 'bg-purple-500/10',
    icon: Sparkles,
    title: 'Como cadastrar questões de uma prova com IA',
    href: '/admin/perguntas',
    hrefLabel: 'Ir para o Banco de Perguntas',
    steps: [
      { label: 'Em "Perguntas", clique em "Criar Pergunta com IA".', note: null },
      { label: 'Envie a prova em PDF, DOCX ou imagem. O gabarito é opcional e também pode ser planilha.', note: 'Sem gabarito, a IA sugere as respostas. Confira todas.' },
      { label: 'Aguarde a IA extrair e organizar as questões.', note: null },
      { label: 'Revise enunciado, alternativas, resposta, disciplina e banca. Aceite só as que estiverem certas.', note: 'As repetidas aparecem como duplicadas e não são salvas.' },
      { label: 'Salve as questões aceitas.', note: 'Se a prova só trouxer "Conhecimentos Específicos", troque pela matéria antes de salvar.' },
    ],
  },
  {
    id: 'gerenciar-usuario',
    category: 'Usuarios',
    categoryColor: 'text-green-600 dark:text-green-400',
    categoryBg: 'bg-green-500/10',
    icon: UserCog,
    title: 'Como gerenciar usuários',
    href: '/admin/usuarios',
    hrefLabel: 'Ir para Usuários',
    steps: [
      { label: 'Em "Administração" → "Usuários", busque por nome, e-mail ou CPF.', note: 'As pessoas criam a própria conta. Para trazer alguém, envie um convite de simulado.' },
      { label: 'Nas ações, altere o papel entre "Administrador" e "Usuário comum".', note: 'Você não pode tirar o seu próprio acesso de administrador.' },
      { label: 'Use "Inativar" para bloquear o acesso sem perder o histórico.', note: null },
      { label: 'Para o usuário comum, dá para enviar uma nova senha por e-mail.', note: null },
      { label: 'Em "Administração" → "Permissões", defina o que cada papel pode ver e fazer.', note: null },
    ],
  },
  {
    id: 'vouchers',
    category: 'Usuarios',
    categoryColor: 'text-green-600 dark:text-green-400',
    categoryBg: 'bg-green-500/10',
    icon: Ticket,
    title: 'Como liberar o Premium com vouchers',
    href: '/admin/vouchers',
    hrefLabel: 'Ir para Vouchers',
    steps: [
      { label: 'Em "Administração" → "Vouchers", clique em "Gerar Vouchers".', note: null },
      { label: 'Escolha a duração do Premium e a quantidade, de 1 a 50 códigos por vez.', note: 'Cada código é de uso único e serve para quem está no plano gratuito.' },
      { label: 'Envie o código. A pessoa usa em "Inserir voucher", no menu do perfil.', note: null },
      { label: 'Em "Detalhes" você vê quem usou e até quando vale.', note: 'Revogar um voucher já usado encerra o Premium que ele liberou.' },
    ],
  },
  {
    id: 'catalogo',
    category: 'Catalogo',
    categoryColor: 'text-orange-600 dark:text-orange-400',
    categoryBg: 'bg-orange-500/10',
    icon: Layers,
    title: 'Como configurar o catálogo',
    href: '/admin/disciplinas',
    hrefLabel: 'Ir para Disciplinas',
    steps: [
      { label: 'Em "Início" ficam os atalhos do catálogo: Disciplinas, Tipos, Bancas, Tags e Cursos.', note: null },
      { label: 'Em Disciplinas, cadastre matérias, como Contabilidade Pública ou Clínica Médica.', note: 'Blocos de edital, como "Conhecimentos Específicos", não são matérias: o conteúdo muda a cada cargo.' },
      { label: 'Em Tipos, cadastre a categoria da prova: Concurso Público, ENEM, Certificação.', note: null },
      { label: 'Em Bancas, informe nome, sigla e regra de correção.', note: 'Não dá para repetir uma banca já cadastrada.' },
      { label: 'Em Tags, cadastre o assunto cobrado, como Crase ou Licitações.', note: null },
      { label: 'Para tirar um item das listas, inative. Simulados já criados não mudam.', note: null },
    ],
  },
  {
    id: 'enviar-whatsapp',
    category: 'Comunicacao',
    categoryColor: 'text-teal-600 dark:text-teal-400',
    categoryBg: 'bg-teal-500/10',
    icon: Send,
    title: 'Como enviar mensagem pelo WhatsApp',
    href: '/admin/comunicacao',
    hrefLabel: 'Ir para Comunicação',
    steps: [
      { label: 'Em "Administração" → "Comunicação", abra "WhatsApp".', note: null },
      { label: 'Clique em "Selecionar destinatários" e filtre por Premium, comuns ou administradores.', note: 'Só aparecem usuários com WhatsApp cadastrado.' },
      { label: 'Escolha um template ou escreva a mensagem. Dá para inserir nome e e-mail de cada pessoa.', note: null },
      { label: 'Se quiser, insira links e imagens em qualquer ponto do texto.', note: 'Imagens JPG, PNG, WEBP ou GIF de até 5 MB. Vídeo não é aceito.' },
      { label: 'Confira a pré-visualização e envie. Depois, acompanhe o status no histórico.', note: 'Se alguma mensagem falhar, use "Retentar".' },
    ],
  },
  {
    id: 'templates-whatsapp',
    category: 'Comunicacao',
    categoryColor: 'text-teal-600 dark:text-teal-400',
    categoryBg: 'bg-teal-500/10',
    icon: MessageSquareMore,
    title: 'Como gerenciar templates de WhatsApp',
    href: '/admin/comunicacao',
    hrefLabel: 'Ir para Comunicação',
    steps: [
      { label: 'Em "WhatsApp", abra "Templates" e clique em "Novo Template".', note: null },
      { label: 'Informe nome, categoria e conteúdo.', note: 'Variáveis disponíveis: {{nome}}, {{primeiro_nome}}, {{email}}, {{data}} e {{horario}}.' },
      { label: 'Salve. Os templates ativos aparecem na hora de enviar, e os favoritos vêm primeiro.', note: null },
      { label: 'Nas ações, dá para editar, duplicar, favoritar ou excluir.', note: 'A exclusão não pode ser desfeita.' },
    ],
  },
  {
    id: 'enviar-email',
    category: 'Comunicacao',
    categoryColor: 'text-teal-600 dark:text-teal-400',
    categoryBg: 'bg-teal-500/10',
    icon: Mail,
    title: 'Como enviar e-mail aos usuários',
    href: '/admin/comunicacao',
    hrefLabel: 'Ir para Comunicação',
    steps: [
      { label: 'Em "Comunicação", abra "E-mail" e selecione os destinatários.', note: null },
      { label: 'Escreva o título e o corpo do e-mail. A pré-visualização atualiza enquanto você digita.', note: null },
      { label: 'Clique em "Enviar e-mail" e acompanhe no histórico se foi entregue, aberto ou rejeitado.', note: null },
    ],
  },
  {
    id: 'avisos',
    category: 'Comunicacao',
    categoryColor: 'text-teal-600 dark:text-teal-400',
    categoryBg: 'bg-teal-500/10',
    icon: Megaphone,
    title: 'Como criar avisos na plataforma',
    href: '/admin/comunicacao',
    hrefLabel: 'Ir para Comunicação',
    steps: [
      { label: 'Em "Comunicação", abra "Avisos" e preencha o título e a mensagem.', note: null },
      { label: 'Escolha o tipo: "Aviso Único" aparece uma vez para cada usuário; "Por Período" aparece entre as datas de início e término.', note: null },
      { label: 'Confira a pré-visualização e clique em "Publicar aviso".', note: 'Se estiver ativo, ele aparece na hora para os usuários.' },
      { label: 'Em "Gerenciar", edite, inative ou exclua os avisos.', note: 'No aviso único, dá para ver quem já recebeu e dispensou.' },
    ],
  },
];

const ADMIN_FAQS = [
  { q: 'Por que não consigo usar "Conhecimentos Específicos" como disciplina?', a: 'Porque esse bloco muda de conteúdo a cada cargo. Uma questão de Contabilidade e uma de Medicina ficariam juntas e cairiam na prova errada. Cadastre a questão na matéria dela. No simulado por edital, o bloco "Conhecimentos Específicos" continua aparecendo, montado com as matérias do cargo.' },
  { q: 'As questões geradas pela IA ficam no banco?', a: 'Sim. Ao criar um simulado com IA, as questões geradas são salvas no banco, cada uma na sua matéria, e podem ser usadas em outros simulados.' },
  { q: 'De qual banca vêm as questões do simulado com IA?', a: 'Da banca do edital e da NEXUS. Questões de outras bancas não entram. A IA gera as que faltarem, no estilo da banca do edital.' },
  { q: 'Por que o simulado com IA parou em Atualidades?', a: 'Atualidades usa só questões do banco, com prova dos últimos 2 anos, porque a IA pode errar fatos recentes. A mensagem informa quantas faltam. Cadastre as questões com o ano da prova e tente de novo.' },
  { q: 'Como o sistema sorteia as questões do simulado manual?', a: 'Na criação, ele sorteia entre as questões ativas de cada disciplina, do tipo escolhido, da banca selecionada, da NEXUS e sem banca. Se faltar questão, ele avisa antes de criar.' },
  { q: 'Posso reutilizar questões em vários simulados?', a: 'Sim. O banco é compartilhado, e a mesma questão pode entrar em quantos simulados precisar.' },
  { q: 'Por que o sistema diz que a questão já existe?', a: 'O enunciado é único no banco. Se ele já foi cadastrado, a questão nova é recusada no cadastro, na importação e na leitura por IA.' },
  { q: 'O simulado começa como rascunho?', a: 'Não. Ele já nasce publicado. Para tirar do ar, use "Despublicar" no menu (⋮); para voltar, use "Publicar".' },
  { q: 'O que acontece se eu inativar uma disciplina em uso?', a: 'Ela some das opções para novos simulados e questões, mas os simulados já criados continuam funcionando.' },
  { q: 'Qual a diferença entre Encerrar, Arquivar e Excluir um simulado?', a: 'Encerrar bloqueia novas participações. Arquivar tira o simulado do ar e mantém dados e participações. Excluir remove da plataforma e não pode ser desfeito pela tela. Na dúvida, arquive.' },
  { q: 'Como reativar um simulado arquivado?', a: 'Não há botão para isso na tela. Fale com o suporte e informe o nome do simulado.' },
  { q: 'Simulado público aparece para todos?', a: 'Sim, para qualquer usuário com conta. No privado, só participam o criador, os administradores e quem aceitou um convite. Em ambos, responder exige o Premium; administradores não precisam.' },
  { q: 'Posso convidar quem não tem conta?', a: 'Sim. Digite o e-mail em "Convites", e a pessoa recebe um link para se cadastrar. O convite vale 72 horas.' },
  { q: 'Posso gerar um Plano de Estudos sem edital?', a: 'Sim. No menu (⋮) de um simulado, clique em "Gerar Plano de Estudos". A IA usa as disciplinas do simulado.' },
  { q: 'Qual a diferença entre Quiz ao Vivo e Simulado?', a: 'No simulado, cada um responde no seu tempo, dentro do período definido. No quiz, todos respondem juntos na mesma sala, com ranking ao vivo. O quiz é gratuito; o simulado faz parte do Premium.' },
  { q: 'Participantes precisam de conta para entrar no Quiz ao Vivo?', a: 'Sim. Basta ter uma conta, mesmo gratuita, e digitar o PIN de 6 números.' },
  { q: 'Posso cancelar ou reiniciar um Quiz ao Vivo?', a: 'Sim. Ao cancelar, todos saem da sala e o quiz não pode ser iniciado de novo. Ao reiniciar, a partida volta para a sala de espera e as respostas e pontuações são zeradas.' },
  { q: 'Posso enviar imagens e vídeos pelo WhatsApp?', a: 'Imagens, sim: JPG, PNG, WEBP ou GIF de até 5 MB. Vídeos não são aceitos; envie o link.' },
  { q: 'Qual a diferença entre avisos, e-mail e WhatsApp?', a: 'Avisos aparecem dentro da plataforma, para todos os usuários. E-mail e WhatsApp vão direto para os destinatários que você escolher.' },
  { q: 'Como libero o Premium para alguém sem cobrar?', a: 'Gere um voucher em "Administração" → "Vouchers" e envie o código. A pessoa digita em "Inserir voucher", no menu do perfil.' },
];

const ADMIN_TIPS = [
  { icon: Lightbulb,         text: 'Monte o catálogo (disciplinas, tipos e bancas) antes de criar questões para economizar retrabalho.' },
  { icon: Layers,            text: 'Cadastre a questão na matéria dela, nunca em "Conhecimentos Específicos". É assim que o simulado encontra a questão certa para cada cargo.' },
  { icon: CheckCircle2,      text: 'Revise sempre as questões lidas pela IA antes de salvar. Gabaritos podem precisar de ajuste.' },
  { icon: FileQuestion,      text: 'Preencha banca, concurso e ano. A banca define em quais simulados a questão entra, e o ano é obrigatório para usar Atualidades.' },
  { icon: Archive,           text: 'Prefira Arquivar em vez de Excluir simulados. O histórico de participações é mantido.' },
  { icon: Info,              text: 'Prefira inativar em vez de excluir itens já vinculados a simulados, como disciplina, tipo ou questão.' },
  { icon: ShieldCheck,       text: 'Mantenha pelo menos dois administradores ativos para garantir continuidade de acesso.' },
  { icon: MessageSquareMore, text: 'Use templates de WhatsApp para padronizar comunicados frequentes e agilizar o envio.' },
  { icon: AlertTriangle,     text: 'Use avisos com moderação: eles aparecem para todos os usuários ao entrar na plataforma.' },
];

/* ══════════════════════════════════════════════════════════════════════════
   CATEGORY META
══════════════════════════════════════════════════════════════════════════ */

const CATEGORY_META: Record<string, { color: string; bg: string; border: string; label: string }> = {
  Simulados:   { color: 'text-blue-600 dark:text-blue-400',    bg: 'bg-blue-500/10',    border: 'border-blue-500/20',    label: 'Simulados'      },
  QuizAoVivo:  { color: 'text-rose-600 dark:text-rose-400',    bg: 'bg-rose-500/10',    border: 'border-rose-500/20',    label: 'Quiz ao Vivo'   },
  Questoes:    { color: 'text-purple-600 dark:text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/20',  label: 'Questões'       },
  Usuarios:    { color: 'text-green-600 dark:text-green-400',  bg: 'bg-green-500/10',   border: 'border-green-500/20',   label: 'Usuários'       },
  Catalogo:    { color: 'text-orange-600 dark:text-orange-400',bg: 'bg-orange-500/10',  border: 'border-orange-500/20',  label: 'Catálogo'       },
  Comunicacao: { color: 'text-teal-600 dark:text-teal-400',    bg: 'bg-teal-500/10',   border: 'border-teal-500/20',    label: 'Comunicação'    },
};

/* ══════════════════════════════════════════════════════════════════════════
   PARTICIPANT HELP
══════════════════════════════════════════════════════════════════════════ */

function ParticipantHelp() {
  return (
    <div className="space-y-2">
      <Accordion type="single" collapsible className="space-y-2">
        {PARTICIPANT_SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <AccordionItem
              key={section.id}
              value={section.id}
              className="border border-border/60 rounded-xl overflow-hidden bg-card px-0"
            >
              <AccordionTrigger className="px-5 py-4 hover:bg-muted/30 hover:no-underline [&>svg]:shrink-0">
                <div className="flex items-center gap-3 text-left">
                  <div className={cn('shrink-0 w-9 h-9 rounded-lg flex items-center justify-center', section.bg)}>
                    <Icon className={cn('h-4 w-4', section.color)} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">{section.title}</span>
                      {section.badge && (
                        <Badge variant="secondary" className="text-[10px] h-4 px-1.5">{section.badge}</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{section.steps.length} passos</p>
                  </div>
                </div>
              </AccordionTrigger>
              <AccordionContent className="px-0 pb-0">
                <ol className="px-5 pb-5 pt-1 space-y-4 border-t border-border/40">
                  {section.steps.map((step, i) => (
                    <li key={i} className="flex gap-3 pt-4 first:pt-4">
                      <span className={cn(
                        'shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mt-0.5',
                        section.bg, section.color,
                      )}>
                        {i + 1}
                      </span>
                      <div>
                        <p className="text-sm font-semibold leading-snug">{step.title}</p>
                        <p className="text-sm text-muted-foreground mt-0.5 leading-relaxed">{step.desc}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </AccordionContent>
            </AccordionItem>
          );
        })}
      </Accordion>

      <div className="flex items-start gap-3 p-4 rounded-xl border border-border/60 bg-muted/40 mt-4">
        <div className="shrink-0 w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center mt-0.5">
          <HelpCircle className="h-4 w-4 text-primary" />
        </div>
        <div>
          <p className="text-sm font-semibold text-foreground">Precisa de mais ajuda?</p>
          <p className="text-sm text-muted-foreground mt-0.5">
            Escreva para{' '}
            <a href="mailto:support@nexusimulator.com" className="text-primary hover:underline">support@nexusimulator.com</a>.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   ADMIN GUIDE CARD
══════════════════════════════════════════════════════════════════════════ */

/* ══════════════════════════════════════════════════════════════════════════
   ADMIN HELP
══════════════════════════════════════════════════════════════════════════ */

function GuideList({ guides }: { guides: typeof ADMIN_GUIDES }) {
  return (
    <Accordion type="single" collapsible className="space-y-2">
      {guides.map(guide => {
        const Icon = guide.icon;
        const meta = CATEGORY_META[guide.category] ?? { color: 'text-primary', bg: 'bg-primary/10', border: 'border-primary/20', label: guide.category };
        return (
          <AccordionItem
            key={guide.id}
            value={guide.id}
            className="border border-border/60 rounded-xl overflow-hidden bg-card px-0"
          >
            <AccordionTrigger className="px-5 py-4 hover:bg-muted/30 hover:no-underline [&>svg]:shrink-0">
              <div className="flex items-center gap-3 text-left">
                <div className={cn('shrink-0 w-9 h-9 rounded-lg flex items-center justify-center', meta.bg)}>
                  <Icon className={cn('h-4 w-4', meta.color)} />
                </div>
                <div>
                  <p className="text-sm font-semibold leading-snug">{guide.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{guide.steps.length} passos</p>
                </div>
              </div>
            </AccordionTrigger>
            <AccordionContent className="px-0 pb-0">
              <ol className="px-5 pb-5 pt-1 space-y-4 border-t border-border/40">
                {guide.steps.map((step, i) => (
                  <li key={i} className="flex items-start gap-3 pt-4 first:pt-4">
                    <span className={cn(
                      'shrink-0 w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center mt-0.5',
                      meta.bg, meta.color,
                    )}>
                      {i + 1}
                    </span>
                    <div className="space-y-1.5 min-w-0">
                      <p className="text-sm leading-relaxed">{step.label}</p>
                      {step.note && (
                        <p className="text-xs text-muted-foreground bg-muted/60 px-3 py-2 rounded-lg border border-border/50">
                          💡 {step.note}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
              {guide.href && (
                <div className="px-5 pb-5">
                  <Button variant="outline" size="sm" asChild className="rounded-lg">
                    <Link href={guide.href}>
                      <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                      {guide.hrefLabel}
                    </Link>
                  </Button>
                </div>
              )}
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
  );
}

function AdminHelp() {
  const [search, setSearch] = useState('');
  const q = search.toLowerCase().trim();

  const filteredGuides = ADMIN_GUIDES.filter(g =>
    !q ||
    g.title.toLowerCase().includes(q) ||
    CATEGORY_META[g.category]?.label.toLowerCase().includes(q) ||
    g.steps.some(s => s.label.toLowerCase().includes(q)),
  );

  const filteredFaqs = ADMIN_FAQS.filter(f =>
    !q || f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q),
  );

  const hasResults = filteredGuides.length > 0 || filteredFaqs.length > 0;

  return (
    <div className="space-y-6">

      {/* Search */}
      <div className="relative max-w-[33.6rem]">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          placeholder="Buscar guias e perguntas…"
          className="pl-9"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {/* Search results */}
      {q && (
        <div className="space-y-6">
          {!hasResults && (
            <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
              <Search className="h-10 w-10 mb-3 opacity-30" />
              <p className="text-sm">Nenhum resultado para <span className="font-medium">"{search}"</span>.</p>
            </div>
          )}
          {filteredGuides.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Guias ({filteredGuides.length})
              </p>
              <GuideList guides={filteredGuides} />
            </div>
          )}
          {filteredFaqs.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                FAQ ({filteredFaqs.length})
              </p>
              <Accordion type="single" collapsible className="space-y-2">
                {filteredFaqs.map((f, i) => (
                  <AccordionItem key={i} value={`sf-${i}`} className="border border-border/60 rounded-xl overflow-hidden bg-card px-0">
                    <AccordionTrigger className="px-5 py-4 hover:bg-muted/30 hover:no-underline text-sm font-medium text-left [&>svg]:shrink-0">
                      {f.q}
                    </AccordionTrigger>
                    <AccordionContent className="text-sm text-muted-foreground px-5 pb-5 pt-1 leading-relaxed border-t border-border/40">
                      {f.a}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          )}
        </div>
      )}

      {/* Tabs */}
      {!q && (
        <Tabs defaultValue="guias">
          <TabsList>
            <TabsTrigger value="guias">Guias</TabsTrigger>
            <TabsTrigger value="faq">FAQ</TabsTrigger>
            <TabsTrigger value="praticas">Boas Práticas</TabsTrigger>
          </TabsList>

          {/* Guias */}
          <TabsContent value="guias" className="mt-6 space-y-8">
            {(['Simulados', 'QuizAoVivo', 'Questoes', 'Usuarios', 'Catalogo', 'Comunicacao'] as const).map((cat) => {
              const guides = ADMIN_GUIDES.filter(g => g.category === cat);
              if (!guides.length) return null;
              const meta = CATEGORY_META[cat];
              return (
                <div key={cat} className="space-y-3">
                  <div className="flex items-center gap-3">
                    <span className={cn('text-xs font-bold uppercase tracking-widest', meta.color)}>{meta.label}</span>
                    <div className="flex-1 h-px bg-border/60" />
                    <span className="text-xs text-muted-foreground">{guides.length} guias</span>
                  </div>
                  <GuideList guides={guides} />
                </div>
              );
            })}
          </TabsContent>

          {/* FAQ */}
          <TabsContent value="faq" className="mt-6">
            <Accordion type="single" collapsible className="space-y-2">
              {ADMIN_FAQS.map((f, i) => (
                <AccordionItem key={i} value={`f-${i}`} className="border border-border/60 rounded-xl overflow-hidden bg-card px-0">
                  <AccordionTrigger className="px-5 py-4 hover:bg-muted/30 hover:no-underline text-sm font-medium text-left [&>svg]:shrink-0">
                    {f.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-muted-foreground px-5 pb-5 pt-2 leading-relaxed border-t border-border/40">
                    {f.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </TabsContent>

          {/* Boas Práticas */}
          <TabsContent value="praticas" className="mt-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ADMIN_TIPS.map(({ icon: Icon, text }, i) => (
                <div key={i} className="flex gap-3 p-4 rounded-xl border border-border/60 bg-card">
                  <div className="shrink-0 w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center mt-0.5">
                    <Icon className="h-4 w-4 text-primary" />
                  </div>
                  <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Erros comuns a evitar</p>
              {[
                { bad: 'Excluir simulado que ainda tem histórico', good: 'Use "Arquivar": o simulado sai do ar e o histórico é preservado.' },
                { bad: 'Excluir disciplinas em uso', good: 'Prefira inativar: preserva o histórico sem quebrar dados.' },
                { bad: 'Confirmar questões da IA sem revisar', good: 'Sempre leia gabarito e alternativas antes de confirmar.' },
                { bad: 'Cadastrar questão em "Conhecimentos Específicos"', good: 'Use a matéria da questão. O bloco do edital é montado pelo cargo.' },
                { bad: 'Cadastrar Atualidades sem o ano da prova', good: 'Preencha o ano: o simulado com IA só usa as dos últimos 2 anos.' },
                { bad: 'Enviar mensagem WhatsApp sem preview', good: 'Confira a pré-visualização antes de enviar.' },
                { bad: 'Criar aviso para cada comunicado', good: 'Reserve os avisos para o que interessa a todos. Para grupos, use e-mail ou WhatsApp.' },
              ].map(({ bad, good }, i) => (
                <div key={i} className="grid sm:grid-cols-2 gap-2">
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-destructive/5 border border-destructive/15">
                    <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                    <span className="text-sm text-destructive/80">{bad}</span>
                  </div>
                  <div className="flex items-start gap-3 p-3 rounded-xl bg-green-500/5 border border-green-500/15">
                    <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 mt-0.5" />
                    <span className="text-sm text-green-700 dark:text-green-400">{good}</span>
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   PAGE
══════════════════════════════════════════════════════════════════════════ */

export default function AjudaPage() {
  const { isAdmin } = useAuth();
  useEffect(() => { document.title = 'NexusIA | Ajuda'; }, []);

  return (
    <Layout>
      <div className="container py-8 space-y-8">

        {/* Page header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 shrink-0">
              <HelpCircle className="h-8 w-8 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight leading-tight">Central de Ajuda</h1>
              <p className="text-sm text-muted-foreground leading-none mt-0.5">
                {isAdmin
                  ? 'Guias e boas práticas para administradores'
                  : 'Tutoriais para aproveitar ao máximo a plataforma'}
              </p>
            </div>
          </div>
        </div>

        {/* Content */}
        {isAdmin ? <AdminHelp /> : <ParticipantHelp />}

      </div>
    </Layout>
  );
}
