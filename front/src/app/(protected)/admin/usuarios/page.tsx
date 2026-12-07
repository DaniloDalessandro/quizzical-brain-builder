'use client';

import { useEffect } from 'react';
import Layout from '@/components/layout/Layout';
import { AdminGuard } from '@/components/admin/AdminGuard';
import { UsersManagement } from '@/components/admin/UsersManagement';

export default function AdminUsersPage() {
  useEffect(() => { document.title = 'NexusIA | Usuários'; }, []);
  return (
    <AdminGuard>
      <Layout>
        <div className="container py-8 space-y-8">
          <UsersManagement />
        </div>
      </Layout>
    </AdminGuard>
  );
}
