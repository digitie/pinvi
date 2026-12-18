'use client';

import { AdminPage, Section } from '@/components/admin/AdminPage';
import { DependencyHealth, SystemResources } from '@/components/admin/OpsSystemPanels';

// 공용 운영 콘솔 화면(common ops-console-parity §2.5): 의존 API·Docker 수집 상태는 `{ops}/dependencies` +
// `DependencyHealthList`, 컨테이너 표는 `{ops}/resources`(Prometheus 표본 + Docker 메타데이터) + `ResourceBoard`.
export default function AdminSystemPage() {
  return (
    <AdminPage title="시스템 상태" description="의존 API·Docker 수집 상태와 컨테이너 자원">
      <Section title="의존 API">
        <DependencyHealth />
      </Section>
      <Section title="컨테이너·자원">
        <SystemResources />
      </Section>
    </AdminPage>
  );
}
