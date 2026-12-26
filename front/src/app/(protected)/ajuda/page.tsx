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
  Archive, GraduationCap, MoreVertical, Zap,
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
      { title: 'Acesse "Meus Simulados"', desc: 'No menu clique em "Meus Simulados" para ver os simulados que você criou ou incorporou.' },
      { title: 'Explore simulados disponíveis', desc: 'Clique em "Explorar públicos" para descobrir e incorporar simulados abertos a todos os usuários.' },
      { title: 'Clique em "Participar"', desc: 'Uma confirmação será exibida com as regras do simulado. Leia com atenção antes de começar.' },
      { title: 'Responda as questões', desc: 'Navegue entre as questões com os botões de avançar/voltar. Suas respostas são salvas automaticamente.' },
      { title: 'Finalize e veja o gabarito', desc: 'Ao terminar, clique em "Finalizar". Em seguida você pode acessar o gabarito com o resultado detalhado.' },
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
      { title: 'Vá para "Gerenciar" (criadores) ou "Meus Simulados"', desc: 'Criadores e admins veem "Gerenciar" no menu. Clique em "Criar Simulado" ou "Criar com IA".' },
      { title: 'Preencha as informações', desc: 'Defina título, descrição, natureza, datas de início/fim, tempo limite e modo de pontuação.' },
      { title: 'Adicione disciplinas e questões', desc: 'Selecione as disciplinas e defina quantas questões de cada. O sistema sorteia automaticamente do banco ativo.' },
      { title: 'Configure visibilidade', desc: 'Defina se o simulado é público (qualquer um pode incorporar) ou privado (somente convidados).' },
      { title: 'Gerencie pelo menu do card (⋮)', desc: 'Após criar, use o menu hamburguer do card para: editar, publicar/despublicar, arquivar ou excluir o simulado.' },
      { title: 'Publique quando estiver pronto', desc: 'Mude o status para "Publicado" para que os participantes possam acessar e responder.' },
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
      { title: 'Abra o menu do simulado (⋮)', desc: 'No card do simulado, clique no botão de três pontos e selecione "Convites".' },
      { title: 'Pesquise o usuário', desc: 'Digite o nome ou e-mail do participante no campo de busca. Ele já deve ter uma conta no sistema.' },
      { title: 'Envie o convite', desc: 'Clique em "Convidar". O participante receberá uma notificação e poderá aceitar ou recusar.' },
      { title: 'Acompanhe os convites', desc: 'Na tela de convites você vê quem aceitou, recusou ou ainda não respondeu.' },
      { title: 'Convites expiram', desc: 'Convites têm validade. Se o participante não responder a tempo, o convite expira automaticamente.' },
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
      { title: 'Acesse "Plano de Estudos"', desc: 'No menu clique em "Plano de Estudos" ou use o botão "Gerar Plano com IA" na tela de Meus Simulados.' },
      { title: 'Faça upload do edital (opcional)', desc: 'Envie o PDF do edital do concurso. A IA extrai os cargos e o conteúdo programático automaticamente.' },
      { title: 'Escolha o cargo e configure', desc: 'Selecione o cargo desejado, defina as horas diárias disponíveis e a data da prova.' },
      { title: 'Gere o plano', desc: 'A IA cria um cronograma semanal personalizado com divisão de disciplinas, prioridades e metas de estudo.' },
      { title: 'Acompanhe o progresso', desc: 'Marque os tópicos concluídos e veja seu avanço em relação ao plano gerado.' },
    ],
  },
  {
    id: 'ia',
    icon: Sparkles,
    color: 'text-yellow-500',
    bg: 'bg-yellow-500/10',
    border: 'border-yellow-500/20',
    title: 'Usar a Inteligência Artificial',
    badge: 'IA',
    steps: [
      { title: 'Importar questões com IA', desc: 'No banco de questões, use o botão "Criar com IA" para enviar um PDF, DOCX ou XLSX. A IA extrai as questões automaticamente.' },
      { title: 'Revisão antes de salvar', desc: 'A IA apresenta as questões para revisão. Você pode editar, remover ou confirmar cada uma antes de importar.' },
      { title: 'Gerar simulado com IA', desc: 'Na criação de simulado, use "Criar com IA" para gerar um simulado completo a partir de um tema ou arquivo.' },
      { title: 'Agente de desempenho', desc: 'Após participar de simulados, o agente de IA analisa seu desempenho e envia sugestões personalizadas via notificações.' },
      { title: 'Chat de feedback', desc: 'Na tela de gabarito, acesse o chat de feedback para conversar com a IA sobre seus erros e acertos.' },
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
      { title: 'Acesse "Meus Simulados"', desc: 'Clique em "Meus Simulados" no menu para ver todos os simulados criados ou incorporados por você.' },
      { title: 'Veja sua última participação', desc: 'Cada card mostra sua nota da última tentativa. Clique em "Gabarito · XX%" para ver detalhes completos.' },
      { title: 'Gabarito completo', desc: 'O gabarito mostra cada questão com a opção correta, a sua resposta e a justificativa quando disponível.' },
      { title: 'Ranking', desc: 'Use o menu (⋮) do card → "Ver Ranking" para ver sua posição entre todos os participantes.' },
      { title: 'Feedback inteligente', desc: 'No menu (⋮) do card → "Feedback Inteligente" para conversar com a IA sobre seu desempenho e pontos de melhoria.' },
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
      { title: 'Acesse "Editais" no menu', desc: 'No menu lateral clique em "Editais" para abrir a central de análise de editais.' },
      { title: 'Faça upload do edital', desc: 'Clique em "Enviar Edital" e selecione o arquivo PDF. O edital será processado pela IA automaticamente.' },
      { title: 'Aguarde a análise', desc: 'A IA lê o edital e extrai informações relevantes: cargos, requisitos, conteúdo programático e datas.' },
      { title: 'Explore o resumo', desc: 'Veja o resumo estruturado com tópicos de estudo, disciplinas cobradas e pontos de atenção.' },
      { title: 'Use o chat para tirar dúvidas', desc: 'Com o edital carregado, faça perguntas diretas à IA sobre o concurso: "Qual a data da prova?" ou "O que cai em Matemática?".' },
    ],
  },
  {
    id: 'quiz-ao-vivo',
    icon: Zap,
    color: 'text-rose-500',
    bg: 'bg-rose-500/10',
    border: 'border-rose-500/20',
    title: 'Quiz ao Vivo',
    badge: 'Novo',
    steps: [
      { title: 'Acesse "Meus Quizzes" no menu', desc: 'Clique no ícone de raio (⚡) no menu para abrir a área de quizzes ao vivo.' },
      { title: 'Entre com um código', desc: 'Se você recebeu um código de quiz, clique em "Entrar com Código" e digite o código para ingressar na sala.' },
      { title: 'Aguarde o início', desc: 'Após entrar na sala, aguarde o criador iniciar o quiz. Você verá os outros participantes conectados em tempo real.' },
      { title: 'Responda as questões', desc: 'As questões aparecem uma por vez. Responda o mais rápido possível — em alguns modos, quem responde primeiro pontua mais.' },
      { title: 'Veja o resultado', desc: 'Ao final, o ranking é exibido com pontuação e tempo de resposta de todos os participantes.' },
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
      { title: 'Sino no menu', desc: 'O ícone de sino no topo da tela mostra quantas notificações não lidas você tem. Clique para ver um resumo.' },
      { title: 'Página de notificações', desc: 'Clique em "Ver todas" ou acesse o menu "Notificações" para ver a lista completa organizada por data.' },
      { title: 'Tipos de notificação', desc: 'Você pode receber: convites para simulados, avisos de encerramento (72h e 24h), queda no ranking e sugestões do agente de IA.' },
      { title: 'Responder convites', desc: 'Convites recebidos aparecem em "Convites" no menu. Aceite ou recuse direto pela notificação ou pela página de convites.' },
      { title: 'Marcar como lida', desc: 'Passe o mouse sobre a notificação para ver os botões de marcar como lida, abrir ou remover.' },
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
      { label: 'Acesse "Gerenciar" no menu → botão "Criar Simulado".', note: null },
      { label: 'Preencha o título, descrição, natureza, cargo e órgão do simulado.', note: null },
      { label: 'Selecione as disciplinas e defina a quantidade de questões por disciplina.', note: 'O sistema sorteará automaticamente do banco de questões ativas.' },
      { label: 'Configure visibilidade: "Público" ou "Privado" (somente convidados).', note: null },
      { label: 'Defina tempo limite (em minutos) e número de tentativas, se necessário.', note: 'Deixe em branco para sem limite.' },
      { label: 'Clique em "Salvar". O simulado é criado com status "Rascunho".', note: null },
      { label: 'Quando estiver pronto, altere o status para "Publicado" pelo menu (⋮) do card.', note: null },
    ],
  },
  {
    id: 'arquivar-simulado',
    category: 'Simulados',
    categoryColor: 'text-blue-600 dark:text-blue-400',
    categoryBg: 'bg-blue-500/10',
    icon: Archive,
    title: 'Como arquivar ou excluir um simulado',
    href: null,
    hrefLabel: null,
    steps: [
      { label: 'No card do simulado, clique no botão de menu (⋮) no canto superior direito.', note: null },
      { label: 'Escolha "Arquivar" para tornar o simulado inativo sem perder dados.', note: 'Arquivar preserva histórico de participações. O simulado some da listagem mas pode ser reativado pelo painel admin.' },
      { label: 'Escolha "Excluir" para remover permanentemente o simulado e todos os seus dados.', note: 'Esta ação é irreversível. Prefira arquivar se tiver dúvida.' },
      { label: 'Confirme a ação no diálogo de confirmação que será exibido.', note: null },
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
      { label: 'Digite o e-mail ou nome do participante e clique em "Enviar Convite".', note: 'O participante receberá uma notificação no sistema.' },
      { label: 'O participante aceita o convite na página "Meus Convites" e ganha acesso.', note: null },
      { label: 'Acompanhe o status de cada convite (pendente, aceito, recusado, expirado).', note: null },
    ],
  },
  {
    id: 'ver-ranking',
    category: 'Simulados',
    categoryColor: 'text-blue-600 dark:text-blue-400',
    categoryBg: 'bg-blue-500/10',
    icon: Trophy,
    title: 'Como ver o ranking e resultados',
    href: null,
    hrefLabel: null,
    steps: [
      { label: 'No card do simulado, clique no menu (⋮) → "Ver Ranking".', note: null },
      { label: 'Classificação exibida em tempo real com pontuação, percentual de acerto e tempo.', note: null },
      { label: 'Após encerrar, o ranking é fixado e consultável permanentemente.', note: null },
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
      { label: 'Acesse "Plano de Estudos" no menu ou use o botão "Gerar Plano com IA" em Meus Simulados.', note: null },
      { label: 'Faça upload do PDF do edital do concurso desejado.', note: 'A IA extrai automaticamente os cargos e o conteúdo programático.' },
      { label: 'Selecione o cargo alvo, informe as horas diárias disponíveis e a data da prova.', note: null },
      { label: 'A IA gera um cronograma semanal com divisão de disciplinas e metas de estudo.', note: 'O plano pode ser vinculado a um simulado existente para acompanhar o progresso.' },
      { label: 'Acompanhe e marque os tópicos concluídos conforme avança nos estudos.', note: null },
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
      { label: 'Acesse "Meus Quizzes" no menu (ícone ⚡).', note: null },
      { label: 'Clique em "Novo Quiz" e preencha título e modo de jogo.', note: 'Modos disponíveis: "Primeiro a responder" (velocidade conta) ou "Temporizado" (tempo fixo por questão).' },
      { label: 'Adicione as questões ao quiz (selecionadas do banco de questões).', note: null },
      { label: 'Salve. O quiz fica com status "Rascunho" até você iniciar a sala.', note: null },
      { label: 'Clique em "Iniciar Sala" para abrir a sala e gerar o código de entrada.', note: 'Compartilhe o código com os participantes.' },
      { label: 'Quando todos estiverem conectados, clique em "Começar" para iniciar as questões.', note: null },
      { label: 'Avance as questões manualmente ou aguarde o tempo acabar (modo temporizado).', note: null },
      { label: 'Ao terminar, o ranking final é exibido para todos os participantes.', note: null },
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
      { label: 'Acesse o quiz finalizado em "Meus Quizzes".', note: null },
      { label: 'Clique em "Ver Resultado" para abrir o ranking completo.', note: null },
      { label: 'O resultado mostra pontuação, número de acertos e tempo médio de resposta por participante.', note: null },
      { label: 'Quizzes finalizados ficam arquivados e consultáveis a qualquer momento.', note: null },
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
    hrefLabel: 'Ir para Banco de Questões',
    steps: [
      { label: 'Acesse "Questões" no menu admin.', note: null },
      { label: 'Clique em "Nova Questão".', note: null },
      { label: 'Escolha o tipo: "Múltipla Escolha" ou "Verdadeiro / Falso".', note: null },
      { label: 'Digite o enunciado, preencha as alternativas e marque a correta.', note: null },
      { label: 'Selecione Disciplina, Natureza e adicione Tags opcionais.', note: null },
      { label: 'Salve. A questão fica disponível em qualquer simulado.', note: null },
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
    hrefLabel: 'Ir para Banco de Questões',
    steps: [
      { label: 'Acesse "Questões" e clique em "Importar questões".', note: null },
      { label: 'Baixe o modelo .xlsx ou .json, apague os exemplos e preencha uma questão por linha.', note: 'Múltipla escolha aceita 4 ou 5 alternativas, todas diferentes. Com 4, deixe a alternativa_e vazia.' },
      { label: 'Envie o arquivo (.xlsx, .csv ou .json) e confira a prévia. Nada é gravado nesta etapa.', note: null },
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
    title: 'Como importar questões com IA',
    href: '/admin/perguntas',
    hrefLabel: 'Ir para Banco de Questões',
    steps: [
      { label: 'Acesse "Questões" e clique em "Importar com IA".', note: null },
      { label: 'Faça upload do arquivo. Formatos aceitos: PDF, DOCX, XLSX.', note: null },
      { label: 'Aguarde o processamento: a IA extrai e estrutura as questões automaticamente.', note: null },
      { label: 'Revise enunciados, alternativas e gabaritos antes de confirmar.', note: 'Nunca confirme sem revisar. A IA pode cometer erros.' },
      { label: 'Selecione as questões desejadas e confirme a importação.', note: null },
    ],
  },
  {
    id: 'criar-usuario',
    category: 'Usuarios',
    categoryColor: 'text-green-600 dark:text-green-400',
    categoryBg: 'bg-green-500/10',
    icon: UserCog,
    title: 'Como criar e gerenciar usuários',
    href: '/admin/usuarios',
    hrefLabel: 'Ir para Usuários',
    steps: [
      { label: 'Acesse "Usuários" no menu admin.', note: null },
      { label: 'Clique em "Novo Usuário" e preencha nome, e-mail, CPF e senha.', note: null },
      { label: 'Defina o papel: "Participante" ou "Admin".', note: null },
      { label: 'Para inativar: edite o usuário e altere o status para "Inativo".', note: 'Contas inativas não conseguem fazer login, mas o histórico é preservado.' },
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
      { label: 'Comece pelas Disciplinas: crie as categorias de conhecimento usadas nas questões.', note: 'Ex: Matemática, Português, Legislação.' },
      { label: 'Crie os Tipos/Naturezas: categorias com cor para agrupar questões.', note: null },
      { label: 'Adicione Tags para labels livres de filtragem avançada.', note: 'Opcional.' },
      { label: 'Para inativar um item: clique no botão de inativar. Isso preserva os dados históricos.', note: 'Use inativar, não excluir, para itens já usados.' },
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
      { label: 'Acesse "Comunicação" no menu admin e clique na aba "WhatsApp".', note: null },
      { label: 'Selecione os destinatários: todos os usuários, grupo específico ou usuário individual.', note: null },
      { label: 'Escolha um template de mensagem ou digite manualmente no campo "Mensagem".', note: 'Templates agilizam o envio de mensagens padronizadas.' },
      { label: 'Opcional: insira um link para redirecionar o destinatário (ex: link do simulado).', note: null },
      { label: 'Opcional: faça upload de uma imagem ou vídeo. Formatos aceitos: JPG, PNG, MP4.', note: 'O arquivo será enviado junto com a mensagem.' },
      { label: 'Clique em "Enviar". O preview ao lado mostra exatamente como a mensagem será recebida.', note: null },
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
      { label: 'Na aba "WhatsApp", clique em "Gerenciar Templates".', note: null },
      { label: 'Clique em "Novo Template" e dê um nome e o conteúdo da mensagem.', note: 'Use variáveis como {nome} para personalização automática.' },
      { label: 'Salve o template. Ele ficará disponível no seletor de templates ao compor mensagens.', note: null },
      { label: 'Para editar ou excluir, clique nas ações do template na lista.', note: 'Templates excluídos não podem ser recuperados.' },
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
      { label: 'Na página "Comunicação", clique na aba "Avisos".', note: null },
      { label: 'Clique em "Novo Aviso" e preencha título, mensagem e nível de urgência.', note: 'Urgência "Alta" exibe o aviso em destaque para todos os usuários.' },
      { label: 'Defina a data de expiração (opcional). Avisos sem data ficam ativos até serem removidos.', note: null },
      { label: 'Salve. O aviso aparece automaticamente para os usuários ao entrarem na plataforma.', note: null },
      { label: 'Para remover, clique no aviso na lista e clique em "Excluir" ou altere o status para inativo.', note: null },
    ],
  },
];

const ADMIN_FAQS = [
  { q: 'Posso reutilizar questões em vários simulados?', a: 'Sim. O banco é compartilhado. Uma questão pode ser usada em quantos simulados precisar.' },
  { q: 'O que acontece se eu inativar uma disciplina em uso?', a: 'Ela some das seleções para novos simulados, mas os já criados continuam funcionando normalmente.' },
  { q: 'Como o sistema sorteia as questões?', a: 'Ao publicar, o sistema sorteia aleatoriamente do banco ativo de cada disciplina configurada, respeitando a quantidade definida.' },
  { q: 'Qual a diferença entre Arquivar e Excluir um simulado?', a: 'Arquivar torna o simulado inativo (some da listagem, mas os dados e participações são mantidos e pode ser reativado). Excluir é permanente e remove todos os dados associados. Prefira arquivar quando tiver dúvida.' },
  { q: 'Como reativar um simulado arquivado?', a: 'Acesse o painel de administração e localize o simulado inativo. Edite e altere is_active para verdadeiro, ou entre em contato com o suporte.' },
  { q: 'Posso recuperar dados excluídos?', a: 'Não. Exclusões são definitivas. Prefira sempre arquivar, pois preserva o histórico e permite reativação.' },
  { q: 'Simulado público aparece para todos?', a: 'Sim, para qualquer usuário autenticado. Simulados privados só aparecem para quem recebeu e aceitou um convite.' },
  { q: 'Como encerrar um simulado?', a: 'No card do simulado, clique no menu (⋮) → "Encerrar agora". Isso bloqueia novas participações e libera o Ranking final.' },
  { q: 'O Plano de Estudos gerado pela IA é personalizável?', a: 'Sim. Você pode informar a quantidade de horas diárias disponíveis e a data da prova, e a IA adapta o cronograma. Após gerado, você pode marcar tópicos como concluídos.' },
  { q: 'Posso gerar um Plano de Estudos sem um edital?', a: 'Sim. Você pode gerar um plano de estudos vinculado a um simulado existente, sem precisar enviar um edital. A IA usa as disciplinas do simulado como base.' },
  { q: 'Posso enviar imagens e vídeos pelo WhatsApp?', a: 'Sim. Ao compor uma mensagem na aba WhatsApp, use o campo de upload para anexar uma imagem (JPG/PNG) ou vídeo (MP4). O arquivo é enviado junto com a mensagem.' },
  { q: 'O preview do WhatsApp é em tempo real?', a: 'Sim. O painel da direita na tela de envio atualiza automaticamente conforme você digita a mensagem, insere um link ou faz upload de mídia.' },
  { q: 'Qual a diferença entre Avisos e mensagens WhatsApp?', a: 'Avisos são notificações internas da plataforma, visíveis a todos os usuários ao entrar no sistema. Mensagens WhatsApp são enviadas diretamente para o celular dos destinatários.' },
  { q: 'Os avisos expiram automaticamente?', a: 'Somente se você definir uma data de expiração ao criar o aviso. Sem data, ele fica ativo até ser removido manualmente.' },
  { q: 'Qual a diferença entre Quiz ao Vivo e Simulado?', a: 'Simulados são assíncronos: o participante responde no próprio tempo dentro de um período. Quiz ao Vivo é em tempo real: todos respondem simultaneamente na mesma sala, com ranking ao vivo e velocidade de resposta contando pontos.' },
  { q: 'Participantes precisam de conta para entrar no Quiz ao Vivo?', a: 'Sim. O participante precisa estar autenticado na plataforma. Basta ter uma conta e inserir o código da sala.' },
  { q: 'O criador pode cancelar um Quiz ao Vivo em andamento?', a: 'Sim. Na tela da sala, o criador pode encerrar o quiz antecipadamente. Os resultados parciais são salvos.' },
];

const ADMIN_TIPS = [
  { icon: Lightbulb,         text: 'Monte o catálogo (disciplinas e tipos) antes de criar questões para economizar retrabalho.' },
  { icon: CheckCircle2,      text: 'Revise sempre as questões importadas pela IA antes de confirmar. Gabaritos podem precisar de ajuste.' },
  { icon: AlertTriangle,     text: 'Encerre o simulado antes de divulgar o gabarito para evitar consultas durante a realização.' },
  { icon: Archive,           text: 'Prefira Arquivar em vez de Excluir simulados. O histórico de participações é mantido e o simulado pode ser reativado.' },
  { icon: Info,              text: 'Use inativar em vez de excluir para qualquer item (disciplina, tipo, questão) já vinculado a simulados.' },
  { icon: ShieldCheck,       text: 'Mantenha pelo menos dois administradores ativos para garantir continuidade de acesso.' },
  { icon: GraduationCap,     text: 'Use o Plano de Estudos com IA para orientar participantes: vincule o plano ao simulado do concurso para um acompanhamento completo.' },
  { icon: MessageSquareMore, text: 'Use templates de WhatsApp para padronizar comunicados frequentes e agilizar o envio em massa.' },
  { icon: Megaphone,         text: 'Avisos de urgência alta são exibidos em destaque para todos os usuários. Use com moderação para não gerar fadiga.' },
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
            Entre em contato com o administrador da plataforma para suporte adicional.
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
                { bad: 'Excluir simulado que ainda tem histórico', good: 'Use "Arquivar": o histórico é preservado e o simulado pode ser reativado.' },
                { bad: 'Excluir disciplinas em uso', good: 'Prefira inativar: preserva o histórico sem quebrar dados.' },
                { bad: 'Confirmar questões da IA sem revisar', good: 'Sempre leia gabarito e alternativas antes de confirmar.' },
                { bad: 'Publicar simulado sem questões suficientes', good: 'Verifique se o banco tem questões ativas suficientes para cada disciplina.' },
                { bad: 'Excluir usuário para suspender acesso', good: 'Use "Inativar conta": mantém o histórico de participações.' },
                { bad: 'Enviar mensagem WhatsApp sem preview', good: 'Confira o preview à direita antes de enviar. Ele mostra exatamente o que o destinatário verá.' },
                { bad: 'Criar aviso urgente para cada comunicado', good: 'Reserve urgência alta para situações críticas; avisos normais não interrompem o fluxo do usuário.' },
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
