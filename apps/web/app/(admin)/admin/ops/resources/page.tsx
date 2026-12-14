'use client';

import { OpsResourceScreen, opsNavLabel, opsResourcesSchema } from '@kor-travel/ui/ops';
import { z } from 'zod';
import { AdminPage } from '@/components/admin/AdminPage';
import { readOps } from '@/lib/admin-ops';

const capabilities = z.object({ capabilities: z.array(z.string()) });

export default function ResourcesPage() {
  return (
    <AdminPage title={opsNavLabel('resources')}>
      <OpsResourceScreen
        loadCapabilities={(signal) => readOps('/capabilities', capabilities, { signal })}
        loadResources={(signal) => readOps('/resources', opsResourcesSchema, { signal })}
      />
    </AdminPage>
  );
}
