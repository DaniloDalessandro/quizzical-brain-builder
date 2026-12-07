import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Perguntas | NexusIA',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
