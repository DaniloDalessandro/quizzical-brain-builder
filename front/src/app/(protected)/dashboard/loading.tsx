import Layout from '@/components/layout/Layout';
import { DashboardSkeleton } from '@/components/loading';

export default function DashboardLoading() {
  return (
    <Layout>
      <DashboardSkeleton />
    </Layout>
  );
}
