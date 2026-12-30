'use client';

import { SettingsSection } from '@kor-travel/ui/settings';
import { useState } from 'react';

import { AdminSettingsPage } from '@/components/admin/AdminSettingsPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { Checkbox } from '@/components/admin/ui/checkbox';
import { saveAdminTablePreferences, useAdminTablePreferences } from '@/lib/admin-table-preferences';

const previewColumns: AdminTableColumn<{ label: string; value: string }>[] = [
  { key: 'label', header: '항목', cell: (row) => row.label },
  { key: 'value', header: '표시 방식', cell: (row) => row.value },
];

export default function AdminGeneralSettingsPage() {
  const preferences = useAdminTablePreferences();
  const [failed, setFailed] = useState(false);

  function change(option: keyof typeof preferences, checked: boolean) {
    const saved = saveAdminTablePreferences({ ...preferences, [option]: checked });
    setFailed(!saved);
  }

  return (
    <AdminSettingsPage section="general" title="설정" description="관리 화면 표시 방식">
      <SettingsSection
        title="표 보기"
        description="이 브라우저의 관리자 화면에만 바로 적용됩니다. 두 항목을 모두 끄면 기본 보기로 돌아갑니다."
      >
        <div className="grid min-w-0 gap-4">
          <fieldset>
            <legend className="sr-only">표 표시 옵션</legend>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-2 text-sm">
              <Checkbox
                checked={preferences.large}
                onCheckedChange={(value) => change('large', value === true)}
              />
              표 기본 글자 크게 보기
            </label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-2 text-sm">
              <Checkbox
                checked={preferences.lines}
                onCheckedChange={(value) => change('lines', value === true)}
              />
              열 구분선 표시
            </label>
          </fieldset>
          {failed && (
            <p role="alert">
              표시 설정을 저장하지 못했습니다. 브라우저의 사이트 데이터 저장 권한을 확인하세요.
            </p>
          )}
          <AdminTable
            ariaLabel="표 보기 예시"
            received
            columns={previewColumns}
            rows={[
              { label: '기본 글자', value: preferences.large ? '크게' : '보통' },
              { label: '열 구분선', value: preferences.lines ? '표시' : '숨김' },
            ]}
            rowKey={(row) => row.label}
          />
        </div>
      </SettingsSection>
    </AdminSettingsPage>
  );
}
