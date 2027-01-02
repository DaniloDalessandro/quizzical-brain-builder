'use client';

import { Badge } from '@/components/ui/badge';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { HelpCircle } from 'lucide-react';
import { useInView } from '@/hooks/useInView';

const faqs = [
  {
    question: 'O que é o NexusIA?',
    answer:
      'O NexusIA é uma plataforma de estudos que oferece dois módulos principais: simulados personalizados e quizzes interativos ao vivo. Com recursos de inteligência artificial, você pode gerar questões, analisar seu desempenho e acompanhar sua evolução ao longo do tempo.',
  },
  {
    question: 'O que está incluído no plano gratuito?',
    answer:
      'Você cria e joga quizzes ao vivo, vê a explicação das questões, os rankings e o histórico dos seus quizzes. É gratuito para sempre, sem cartão de crédito.',
  },
  {
    question: 'O que exige assinatura?',
    answer:
      'Os simulados, o plano de estudos e os recursos de inteligência artificial para estudar fazem parte dos planos pagos. Vale também para quem é convidado para um simulado. Os quizzes ao vivo são sempre gratuitos.',
  },
  {
    question: 'O sistema possui simulados e quizzes?',
    answer:
      'Sim. O NexusIA oferece dois módulos distintos: Simulados (provas com tempo, questões e gabarito, ideais para estudo individual e em grupo) e Quizzes ao vivo (sessões interativas em tempo real com ranking instantâneo, ideais para desafiar colegas e testar conhecimentos de forma dinâmica).',
  },
  {
    question: 'Como funciona o simulado a partir do edital?',
    answer:
      'Envie o edital em PDF e escolha o cargo. A IA segue as disciplinas e o número de questões da prova e usa questões da banca do edital e da NEXUS. As que faltarem são criadas no estilo da banca. Em Conhecimentos Específicos, entram só as matérias do seu cargo.',
  },
  {
    question: 'Preciso pagar para começar?',
    answer:
      'Não. Basta criar sua conta para começar a usar quizzes gratuitamente — sem limite de tempo e sem necessidade de cartão de crédito. A assinatura é opcional e desbloqueia simulados e recursos de IA.',
  },
  {
    question: 'Posso usar a plataforma indefinidamente de graça?',
    answer:
      'Sim. O plano gratuito não tem prazo de validade. Você pode criar e participar de quizzes para sempre sem pagar nada. A assinatura existe para quem quiser acesso a simulados, IA e recursos avançados.',
  },
  {
    question: 'Como participo de um quiz?',
    answer:
      'Para participar de um quiz ao vivo, você precisa estar cadastrado na plataforma. O criador do quiz compartilha um código de acesso; basta acessar "Meus Quizzes", clicar em "Ingressar com Código" e digitar os 6 números. O organizador também pode convidar você diretamente.',
  },
  {
    question: 'Quais são as formas de pagamento?',
    answer:
      'Cartão de crédito ou Pix. No cartão, a assinatura renova automaticamente até você cancelar. No Pix, você paga o período uma única vez, sem renovação automática.',
  },
  {
    question: 'Posso cancelar a assinatura?',
    answer:
      'Sim, a qualquer momento. O acesso continua até o fim do período já pago e, depois disso, sua conta volta ao plano gratuito.',
  },
  {
    question: 'Tenho um voucher. Como uso?',
    answer:
      'Entre na sua conta, abra o menu do perfil e clique em "Inserir voucher". O código libera o Premium pelo período dele e só pode ser usado uma vez.',
  },
];

export function FaqSection() {
  const { ref, inView } = useInView();

  return (
    <section id="faq" className="py-14">
      <div className="container max-w-3xl">
        <div
          ref={ref}
          className="text-center mb-10 transition-all duration-700"
          style={{ opacity: inView ? 1 : 0, transform: inView ? 'translateY(0)' : 'translateY(24px)' }}
        >
          <Badge className="mb-4 gap-1.5 bg-primary/10 text-primary border-primary/20">
            <HelpCircle className="h-3.5 w-3.5" />Perguntas frequentes
          </Badge>
          <h2 className="text-4xl lg:text-5xl font-black tracking-tight mb-4">
            Tem alguma{' '}
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              dúvida?
            </span>
          </h2>
          <p className="text-xl text-muted-foreground">
            Respondemos as perguntas mais comuns sobre o NexusIA.
          </p>
        </div>

        <div
          style={{
            opacity: inView ? 1 : 0,
            transform: inView ? 'translateY(0)' : 'translateY(24px)',
            transition: 'opacity 0.6s ease 200ms, transform 0.6s ease 200ms',
          }}
        >
          <Accordion type="single" collapsible className="space-y-3">
            {faqs.map((faq, i) => (
              <AccordionItem
                key={i}
                value={`item-${i}`}
                className="border rounded-xl px-5 bg-card hover:shadow-sm transition-shadow"
              >
                <AccordionTrigger className="text-left font-semibold text-base py-4 hover:no-underline">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="text-muted-foreground leading-relaxed pb-4">
                  {faq.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  );
}
