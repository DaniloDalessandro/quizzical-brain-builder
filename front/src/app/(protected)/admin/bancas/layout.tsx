import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Bancas | NexusIA',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
