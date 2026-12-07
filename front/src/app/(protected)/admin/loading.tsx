import Layout from '@/components/layout/Layout';
import { DashboardSkeleton } from '@/components/loading';

export default function AdminLoading() {
  return (
    <Layout>
      <DashboardSkeleton />
    </Layout>
  );
}
