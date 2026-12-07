export const dynamic = 'force-dynamic';

import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/hooks/useAuth';
import QueryProvider from '@/components/providers/QueryProvider';
import { ThemeProvider } from '@/components/providers/ThemeProvider';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import GoogleProvider from '@/components/providers/GoogleProvider';
import { NotificationsProvider } from '@/hooks/useNotifications';
import { HmlBanner } from '@/components/HmlBanner';

export const metadata: Metadata = {
  title: 'NexusIA: Simulados, Quizzes e IA para seus estudos',
  description:
    'Crie simulados personalizados, participe de quizzes interativos e acompanhe sua evolução com inteligência artificial. Plano gratuito para sempre.',
  keywords: [
    'simulados', 'quizzes', 'concursos públicos', 'ENEM', 'vestibular',
    'inteligência artificial', 'preparação', 'estudos', 'NexusIA',
  ],
  openGraph: {
    title: 'NexusIA: Simulados, Quizzes e IA para seus estudos',
    description:
      'Crie simulados personalizados, participe de quizzes interativos e acompanhe sua evolução. Plano gratuito para sempre.',
    type: 'website',
    locale: 'pt_BR',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: '/icon.svg',
  },
  themeColor: '#6366f1',
  manifest: '/manifest.json',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <GoogleProvider>
          <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
            <QueryProvider>
              <AuthProvider>
                <NotificationsProvider>
                  <TooltipProvider>
                    {children}
                    <HmlBanner />
                    <Toaster />
                  </TooltipProvider>
                </NotificationsProvider>
              </AuthProvider>
            </QueryProvider>
          </ThemeProvider>
        </GoogleProvider>
      </body>
    </html>
  );
}
