import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { expect, it, vi } from 'vitest';

import Files from '@/app/(admin)/admin/files/page';
import Backup from '@/app/(admin)/admin/backup/page';
import Retention from '@/app/(admin)/admin/retention/page';
import Mcp from '@/app/(admin)/admin/mcp-tokens/page';
import Audit from '@/app/(admin)/admin/audit/page';
import LocationAudit from '@/app/(admin)/admin/audit/location/page';

const api = vi.hoisted(() => ({
  listFiles: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  getFileSettings: vi.fn().mockResolvedValue({
    attachment_max_upload_bytes: 1024,
    trip_attachment_quota_bytes: 2048,
    user_attachment_quota_bytes: 4096,
  }),
  updateFileSettings: vi.fn().mockImplementation(async (settings) => settings),
  listBackupRecords: vi.fn().mockResolvedValue([]),
  getStorageRetention: vi.fn().mockResolvedValue({ can_execute: false, errors: [] }),
  getRetentionSummary: vi.fn().mockResolvedValue({ execute_enabled: false }),
  listRetentionRuns: vi.fn().mockResolvedValue({ items: [] }),
  listMcpTokens: vi.fn().mockResolvedValue([]),
  listAuthEvents: vi.fn().mockResolvedValue([]),
  listAudit: vi.fn().mockResolvedValue([]),
  listLocationAudit: vi.fn().mockResolvedValue([]),
  verifyChain: vi.fn().mockResolvedValue({ valid: true, rows_checked: 2 }),
}));
vi.mock('@pinvi/api-client', async (load) => ({
  ...(await load<typeof import('@pinvi/api-client')>()),
  adminApi: () => api,
}));
vi.mock('@/lib/admin-api', () => ({ apiClient: {} }));

function setup(page: ReactElement, key: string, title: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
  const sections = container.querySelectorAll('[data-slot="settings-workspace"] [data-section]');
  expect(sections).toHaveLength(1);
  const section = sections[0]!;
  expect(section).toHaveAttribute('data-section', key);
  expect(section).toHaveAccessibleName();
  const heading = screen.getByRole('heading', { name: title, level: 2 });
  expect(section).toContainElement(heading.closest('[data-slot="settings-section"]'));
  return userEvent.setup();
}

it('파일 검색과 전역 설정 저장 조건을 분리한다', async () => {
  const user = setup(<Files />, 'storage', '전역 용량 정책');
  await screen.findByDisplayValue('1024');
  await user.type(screen.getByTestId('admin-files-search'), '사진');
  await user.click(screen.getByTestId('admin-files-search-submit'));
  expect(api.listFiles).toHaveBeenLastCalledWith(expect.objectContaining({ q: '사진' }));
  expect(screen.getByTestId('admin-file-settings-save')).toBeDisabled();
});

it('업로드 한도를 반올림해 표시해도 설정은 바이트 단위 그대로 저장한다', async () => {
  const user = setup(<Files />, 'storage', '전역 용량 정책');
  const field = await screen.findByDisplayValue('1024');
  expect(screen.getByText('1 KiB')).toBeVisible();
  await user.clear(field);
  await user.type(field, '1048575');
  await user.type(screen.getByRole('textbox', { name: '사유' }), '한도 변경');
  await user.click(screen.getByTestId('admin-file-settings-save'));
  expect(api.updateFileSettings).toHaveBeenCalledWith(
    expect.objectContaining({ attachment_max_upload_bytes: 1048575 }),
  );
  expect(await screen.findByText('1 MiB')).toBeVisible();
  expect(field).toHaveValue('1048575');
});

it('백업 이력 갱신은 수동 백업과 별도 동작이다', async () => {
  const user = setup(<Backup />, 'backup', '백업 목록');
  const refresh = screen.getByRole('button', { name: '새로고침' });
  await waitFor(() => expect(refresh).toBeEnabled());
  await user.click(refresh);
  expect(api.listBackupRecords).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('admin-backup-create')).toBeVisible();
});

it('보존 권한 및 실행 게이트를 그대로 적용한다', async () => {
  setup(<Retention />, 'retention', '여행 휴지통·첨부 정리');
  await screen.findByText('실행 기록이 없습니다.');
  expect(screen.getByTestId('admin-retention-execute')).toBeDisabled();
  expect(screen.queryByRole('button', { name: '기한 지난 여행·파일 정리' })).toBeNull();
});

it('MCP 검색 Enter는 대리 발급과 분리하며 상태 선택은 즉시 적용한다', async () => {
  const user = setup(<Mcp />, 'mcp', '대리 발급');
  await user.type(screen.getByTestId('admin-mcp-search'), 'test{Enter}');
  await user.selectOptions(screen.getByTestId('admin-mcp-status'), 'active');
  await waitFor(() =>
    expect(api.listMcpTokens).toHaveBeenLastCalledWith({ limit: 100, q: 'test', status: 'active' }),
  );
  expect(screen.queryByTestId('admin-mcp-issued')).toBeNull();
});

it('감사 링크를 보존하고 요청 시에만 검증 결과를 표시한다', async () => {
  const user = setup(<Audit />, 'audit', '관리자 활동');
  expect(screen.getByRole('link', { name: '위치 감사' })).toHaveAttribute(
    'href',
    '/admin/audit/location',
  );
  expect(api.verifyChain).not.toHaveBeenCalled();
  await user.click(screen.getByTestId('admin-audit-verify'));
  expect(await screen.findByTestId('admin-audit-verify-result')).toHaveTextContent('2건 검증 완료');
});

it('위치 감사는 별도 조회 화면과 돌아가기 링크를 유지한다', async () => {
  const user = setup(<LocationAudit />, 'audit', '위치 접근 기록');
  expect(screen.getByRole('link', { name: '일반 감사 로그' })).toHaveAttribute(
    'href',
    '/admin/audit',
  );
  await user.type(screen.getByTestId('admin-location-user'), ' demo ');
  await user.click(screen.getByTestId('admin-location-submit'));
  await waitFor(() =>
    expect(api.listLocationAudit).toHaveBeenLastCalledWith(
      expect.objectContaining({ userId: 'demo' }),
    ),
  );
});
