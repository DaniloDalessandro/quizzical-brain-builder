import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Termos de Uso — NexusAI',
  description:
    'Regras de uso do NexusAI: conta, planos e pagamentos, conteúdo gerado por IA e responsabilidades.',
};

export default function TermosPage() {
  return (
    <div style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', background: '#f8f7ff', minHeight: '100vh' }}>

      {/* Header */}
      <header style={{
        background: 'linear-gradient(135deg, #312e81 0%, #4338ca 100%)',
        color: '#fff', padding: '48px 24px 36px', textAlign: 'center',
      }}>
        <h1 style={{ fontSize: '2rem', fontWeight: 800, letterSpacing: '-0.5px' }}>
          📄 Termos de Uso
        </h1>
        <p style={{ marginTop: 8, fontSize: '0.95rem', opacity: 0.8 }}>
          NexusAI — Plataforma de Simulados Inteligentes
        </p>
      </header>

      {/* Content */}
      <main style={{ maxWidth: 760, margin: '0 auto', padding: '40px 24px 80px', lineHeight: 1.7, color: '#374151' }}>

        <p style={{ marginTop: 16 }}>
          Estes Termos de Uso regulam o acesso e o uso do <strong>NexusAI</strong> (site e aplicativo).
          Ao criar uma conta ou usar a plataforma, você declara que leu e concorda com estes termos e com a
          nossa <a href="/privacidade" style={{ color: '#4338ca' }}>Política de Privacidade</a>.
        </p>

        <Section title="1. O Serviço">
          <p>
            O NexusAI oferece simulados para concursos, quizzes ao vivo, planos de estudo e questões geradas
            ou organizadas com apoio de inteligência artificial. A plataforma é uma ferramenta de estudo e
            não tem vínculo com bancas examinadoras, órgãos públicos ou editais oficiais.
          </p>
        </Section>

        <Section title="2. Conta de Usuário">
          <ul>
            <li>Você precisa ter pelo menos 16 anos para criar uma conta.</li>
            <li>As informações de cadastro devem ser verdadeiras e mantidas atualizadas.</li>
            <li>Você é responsável por manter sua senha em sigilo e por toda atividade feita na sua conta.</li>
            <li>A conta é pessoal e intransferível.</li>
          </ul>
        </Section>

        <Section title="3. Planos, Pagamentos e Vouchers">
          <ul>
            <li>Parte dos recursos é gratuita; outros exigem um plano pago, com preço e condições exibidos antes da contratação.</li>
            <li>Os pagamentos são processados por parceiros de pagamento e pelas lojas de aplicativos. O NexusAI não armazena dados completos de cartão.</li>
            <li>Assinaturas podem ser canceladas a qualquer momento; o acesso continua até o fim do período já pago.</li>
            <li>Vouchers e códigos promocionais são pessoais, têm validade e regras próprias e não podem ser trocados por dinheiro.</li>
            <li>Pedidos de arrependimento e reembolso seguem o Código de Defesa do Consumidor.</li>
          </ul>
        </Section>

        <Section title="4. Conteúdo Gerado por IA">
          <p>
            Questões, explicações e planos de estudo podem ser gerados por inteligência artificial e podem
            conter imprecisões. Use o conteúdo como apoio ao estudo e confira sempre o edital e as fontes
            oficiais. Se encontrar um erro, use a opção de feedback da questão.
          </p>
        </Section>

        <Section title="5. Regras de Uso">
          <p>Ao usar a plataforma, você se compromete a não:</p>
          <ul>
            <li>Copiar, revender ou distribuir em massa o conteúdo da plataforma.</li>
            <li>Usar robôs, scripts ou meios automatizados para acessar ou extrair dados.</li>
            <li>Manipular rankings, resultados ou o funcionamento dos quizzes ao vivo.</li>
            <li>Publicar conteúdo ilegal, ofensivo ou que viole direitos de terceiros.</li>
            <li>Tentar acessar contas ou áreas restritas sem autorização.</li>
          </ul>
          <p>O descumprimento pode levar à suspensão ou ao encerramento da conta.</p>
        </Section>

        <Section title="6. Conteúdo Criado por Usuários">
          <p>
            Simulados, questões e quizzes criados por usuários continuam sob responsabilidade de quem os criou.
            Ao publicá-los na plataforma, você nos autoriza a exibi-los aos participantes que você escolher.
          </p>
        </Section>

        <Section title="7. Propriedade Intelectual">
          <p>
            A marca, o software, o layout e o conteúdo próprio do NexusAI são protegidos por lei.
            O uso da plataforma não transfere nenhum desses direitos a você.
          </p>
        </Section>

        <Section title="8. Disponibilidade e Responsabilidade">
          <p>
            Trabalhamos para manter o serviço sempre disponível, mas podem ocorrer interrupções para manutenção
            ou por falhas técnicas. O NexusAI não garante aprovação em concursos e não se responsabiliza por
            decisões tomadas com base no conteúdo da plataforma.
          </p>
        </Section>

        <Section title="9. Encerramento da Conta">
          <p>
            Você pode excluir sua conta a qualquer momento nas configurações do perfil. O tratamento dos dados
            após a exclusão segue a nossa Política de Privacidade.
          </p>
        </Section>

        <Section title="10. Alterações destes Termos">
          <p>
            Podemos atualizar estes Termos periodicamente. Mudanças relevantes serão comunicadas por e-mail ou
            notificação no app. Continuar usando a plataforma após a atualização significa concordar com a nova versão.
          </p>
        </Section>

        <Section title="11. Legislação e Contato">
          <p>Estes termos seguem as leis da República Federativa do Brasil. Para dúvidas:</p>
          <ul>
            <li><strong>E-mail:</strong> <a href="mailto:contato@nexusimulator.com" style={{ color: '#4338ca' }}>contato@nexusimulator.com</a></li>
            <li><strong>Site:</strong> <a href="https://nexusimulator.com" style={{ color: '#4338ca' }}>nexusimulator.com</a></li>
          </ul>
        </Section>

        <p style={{ textAlign: 'center', marginTop: 60, fontSize: '0.85rem', color: '#9ca3af' }}>
          Última atualização: Dezembro de 2026
        </p>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginTop: 40 }}>
      <h2 style={{
        fontSize: '1.1rem', fontWeight: 700, color: '#4338ca',
        paddingBottom: 6, borderBottom: '2px solid #e0e7ff', marginBottom: 12,
      }}>
        {title}
      </h2>
      {children}
    </section>
  );
}
