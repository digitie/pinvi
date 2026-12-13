'use client';

import { opsNavLabel } from '@kor-travel/ui/ops';
import { AdminPage } from '@/components/admin/AdminPage';
import { DagsterConsole } from '@/components/admin/DagsterConsole';

export default function SchedulesPage() {
  return (
    <AdminPage title={opsNavLabel('schedules')}>
      <DagsterConsole view="schedules" />
    </AdminPage>
  );
}
