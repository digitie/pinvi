'use client';

import { opsNavLabel } from '@kor-travel/ui/ops';
import { AdminPage } from '@/components/admin/AdminPage';
import { DagsterConsole } from '@/components/admin/DagsterConsole';

export default function DagsterPage() {
  return (
    <AdminPage title={opsNavLabel('dagster')}>
      <DagsterConsole view="dagster" />
    </AdminPage>
  );
}
