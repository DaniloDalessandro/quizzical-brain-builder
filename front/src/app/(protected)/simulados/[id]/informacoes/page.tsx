import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { API as BACKEND } from '@/lib/api';
import InformacoesContent from './InformacoesContent';

// Endereco publico do site para o link e a imagem do preview. Vem de
// NEXT_PUBLIC_APP_URL quando definido; senao, do dominio da propria requisicao
// (nexusimulator.com em PROD, hml.nexusimulator.com em HML).
function appUrl(): string {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  const h = headers();
  const host = h.get('x-forwarded-host') || h.get('host');
  if (!host) return 'http://localhost:3000';
  const proto = h.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export async function generateMetadata({
  params,
}: {
  params: { id: string };
}): Promise<Metadata> {
  const APP_URL = appUrl();
  try {
    const res = await fetch(`${BACKEND}/simulados/${params.id}/og/`, {
      next: { revalidate: 300 },
    });

    if (!res.ok) throw new Error('not found');

    const quiz = await res.json();

    const title = quiz.title ? `${quiz.title} | NEXUSAI` : 'Simulado | NEXUSAI';

    const descParts: string[] = [];
    if (quiz.question_count) descParts.push(`${quiz.question_count} questões`);
    if (quiz.nature_name)    descParts.push(quiz.nature_name);
    if (quiz.cargo)          descParts.push(quiz.cargo);

    const description =
      quiz.description ||
      (descParts.length
        ? `Simulado com ${descParts.join(' · ')}. Participe agora no NEXUSAI e acompanhe sua evolução com análises de IA.`
        : 'Participe agora no NEXUSAI e acompanhe sua evolução com análises de inteligência artificial.');

    const pageUrl = `${APP_URL}/simulados/${params.id}/informacoes`;
    const ogImage = `${APP_URL}/og-image.png`;

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        url: pageUrl,
        siteName: 'NEXUSAI',
        type: 'website',
        images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [ogImage],
      },
    };
  } catch {
    return {
      title: 'Simulado | NEXUSAI',
      description:
        'Acesse e participe de simulados inteligentes no NEXUSAI. Análises de desempenho geradas por IA.',
    };
  }
}

export default function InformacoesPage() {
  return <InformacoesContent />;
}
