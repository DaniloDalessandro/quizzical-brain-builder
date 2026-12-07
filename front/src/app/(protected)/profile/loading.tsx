import Layout from '@/components/layout/Layout';
import { ProfileSkeleton } from '@/components/loading';

export default function ProfileLoading() {
  return (
    <Layout>
      <ProfileSkeleton />
    </Layout>
  );
}
