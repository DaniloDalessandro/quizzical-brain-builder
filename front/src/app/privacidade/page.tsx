import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Política de Privacidade — NexusAI',
  description:
    'Saiba como o NexusAI coleta, usa e protege seus dados pessoais, em conformidade com a LGPD.',
};

export default function PrivacidadePage() {
  return (
    <div style={{ fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', background: '#f8f7ff', minHeight: '100vh' }}>

      {/* Header */}
      <header style={{
        background: 'linear-gradient(135deg, #312e81 0%, #4338ca 100%)',
        color: '#fff', padding: '48px 24px 36px', textAlign: 'center',
      }}>
        <h1 style={{ fontSize: '2rem', fontWeight: 800, letterSpacing: '-0.5px' }}>
          🔒 Política de Privacidade
        </h1>
        <p style={{ marginTop: 8, fontSize: '0.95rem', opacity: 0.8 }}>
          NexusAI — Plataforma de Simulados Inteligentes
        </p>
      </header>

      {/* Content */}
      <main style={{ maxWidth: 760, margin: '0 auto', padding: '40px 24px 80px', lineHeight: 1.7, color: '#374151' }}>

        <p style={{ marginTop: 16 }}>
          Esta Política de Privacidade descreve como o <strong>NexusAI</strong> coleta, usa e protege as
          informações dos seus usuários. Ao utilizar nosso aplicativo, você concorda com as práticas
          descritas neste documento.
        </p>

        <Section title="1. Dados Coletados">
          <p>Coletamos as seguintes categorias de dados:</p>
          <ul>
            <li><strong>Dados de cadastro:</strong> nome completo, e-mail, CPF (opcional), telefone (opcional), data de nascimento, estado e cidade.</li>
            <li><strong>Dados de perfil:</strong> nível de educação, formações acadêmicas, certificações, idiomas e perfil profissional (informações opcionais fornecidas pelo usuário).</li>
            <li><strong>Dados de uso:</strong> simulados realizados, respostas, pontuações, tempo de prova e histórico de participação.</li>
            <li><strong>Dados técnicos:</strong> token de notificação push, endereço IP e dados de sessão.</li>
          </ul>
        </Section>

        <Section title="2. Como Usamos os Dados">
          <ul>
            <li>Autenticação e gerenciamento da sua conta.</li>
            <li>Exibição de resultados, rankings e histórico de simulados.</li>
            <li>Envio de notificações sobre convites, resultados e alertas importantes.</li>
            <li>Geração de planos de estudo personalizados com IA.</li>
            <li>Melhoria contínua da plataforma com base em métricas agregadas e anonimizadas.</li>
          </ul>
        </Section>

        <Section title="3. Compartilhamento de Dados">
          <p>
            Não vendemos nem compartilhamos seus dados pessoais com terceiros para fins comerciais.
            Os dados podem ser compartilhados apenas:
          </p>
          <ul>
            <li>Com provedores de infraestrutura (servidores em nuvem) para operação do serviço, sob acordos de confidencialidade.</li>
            <li>Quando exigido por lei ou ordem judicial.</li>
          </ul>
        </Section>

        <Section title="4. Armazenamento e Segurança">
          <p>
            Seus dados são armazenados em servidores seguros com criptografia em trânsito (HTTPS/TLS).
            Adotamos práticas de segurança adequadas para proteger as informações contra acesso não
            autorizado, alteração, divulgação ou destruição.
          </p>
        </Section>

        <Section title="5. Cookies e Tecnologias Similares">
          <p>
            Utilizamos cookies de sessão (HttpOnly) exclusivamente para autenticação segura.
            Não utilizamos cookies de rastreamento ou publicidade.
          </p>
        </Section>

        <Section title="6. Notificações Push">
          <p>
            Com sua permissão, coletamos um token de dispositivo para envio de notificações push sobre
            convites de simulados e resultados. Você pode desativar as notificações a qualquer momento
            nas configurações do seu dispositivo.
          </p>
        </Section>

        <Section title="7. Seus Direitos (LGPD)">
          <p>Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), você tem direito a:</p>
          <ul>
            <li>Acessar os dados que temos sobre você.</li>
            <li>Corrigir dados incompletos, inexatos ou desatualizados.</li>
            <li>Solicitar a exclusão dos seus dados pessoais.</li>
            <li>Revogar seu consentimento a qualquer momento.</li>
            <li>Solicitar a portabilidade dos seus dados.</li>
          </ul>
          <p>Para exercer esses direitos, entre em contato pelo e-mail abaixo.</p>
        </Section>

        <Section title="8. Retenção de Dados">
          <p>
            Seus dados são mantidos enquanto sua conta estiver ativa. Após a exclusão da conta, os dados
            pessoais são removidos em até 30 dias, exceto quando a retenção for exigida por obrigação legal.
          </p>
        </Section>

        <Section title="9. Menores de Idade">
          <p>
            O NexusAI é destinado a maiores de 16 anos. Não coletamos intencionalmente dados de crianças
            ou adolescentes menores de 16 anos. Caso identifiquemos tal situação, os dados serão removidos.
          </p>
        </Section>

        <Section title="10. Alterações nesta Política">
          <p>
            Podemos atualizar esta Política de Privacidade periodicamente. Notificaremos os usuários sobre
            mudanças significativas por e-mail ou notificação no app.
          </p>
        </Section>

        <Section title="11. Contato">
          <p>Para dúvidas, solicitações ou reclamações relacionadas à privacidade:</p>
          <ul>
            <li><strong>E-mail:</strong> <a href="mailto:contato@nexusimulator.com" style={{ color: '#4338ca' }}>contato@nexusimulator.com</a></li>
            <li><strong>Site:</strong> <a href="https://nexusimulator.com" style={{ color: '#4338ca' }}>nexusimulator.com</a></li>
          </ul>
        </Section>

        <p style={{ textAlign: 'center', marginTop: 60, fontSize: '0.85rem', color: '#9ca3af' }}>
          Última atualização: Setembro de 2026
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
