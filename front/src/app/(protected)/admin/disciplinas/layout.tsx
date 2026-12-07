import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Disciplinas | NexusIA',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
