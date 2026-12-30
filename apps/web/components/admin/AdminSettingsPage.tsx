import { SettingsWorkspace } from '@kor-travel/ui/settings';
import { AdminPage, type AdminPageProps } from '@/components/admin/AdminPage';

type SettingsPageProps = AdminPageProps & {
  section: 'general' | 'storage' | 'backup' | 'retention' | 'mcp' | 'audit';
};

/** 독립 URL인 설정 화면은 현재 페이지의 구역만 연다. 제목과 페이지 동작은 기존 셸에 둔다. */
export function AdminSettingsPage({ section, children, ...page }: SettingsPageProps) {
  return (
    <AdminPage {...page}>
      <SettingsWorkspace sections={{ [section]: children }} />
    </AdminPage>
  );
}
