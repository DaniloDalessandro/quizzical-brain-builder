import Layout from '@/components/layout/Layout';
import { RankingSkeleton } from '@/components/loading';

export default function RankingLoading() {
  return (
    <Layout>
      <RankingSkeleton />
    </Layout>
  );
}
