import Layout from '@/components/layout/Layout';
import { TableSkeleton } from '@/components/loading';

export default function DisciplinasLoading() {
  return (
    <Layout>
      <TableSkeleton rows={8} />
    </Layout>
  );
}
