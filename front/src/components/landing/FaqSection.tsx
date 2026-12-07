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
      'O plano gratuito permite criar e participar de quizzes interativos ao vivo, acessar gabaritos comentados, visualizar rankings e acompanhar sua evolução. É gratuito para sempre, sem limite de tempo.',
  },
  {
    question: 'O que exige assinatura?',
    answer:
      'Simulados personalizados e os recursos de inteligência artificial (geração de questões, análise de desempenho por IA) estão disponíveis apenas nos planos pagos. Quizzes e funcionalidades básicas são sempre gratuitos.',
  },
  {
    question: 'O sistema possui simulados e quizzes?',
    answer:
      'Sim. O NexusIA oferece dois módulos distintos: Simulados (provas com tempo, questões e gabarito, ideais para estudo individual e em grupo) e Quizzes ao vivo (sessões interativas em tempo real com ranking instantâneo, ideais para desafiar colegas e testar conhecimentos de forma dinâmica).',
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
      'Para participar de um quiz ao vivo, você precisa estar cadastrado na plataforma. O criador do quiz compartilha um código de acesso; basta acessar "Meus Quizzes" e clicar em "Ingressar com Código". Você pode também ser convidado diretamente pelo organizador.',
  },
  {
    question: 'Posso cancelar a assinatura?',
    answer:
      'Sim. Você pode cancelar a assinatura a qualquer momento. Após o cancelamento, seu acesso aos recursos premium permanece ativo até o fim do período já pago. Após isso, sua conta volta automaticamente ao plano gratuito.',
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
