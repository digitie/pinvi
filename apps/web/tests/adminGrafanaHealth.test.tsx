import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@pinvi/api-client';
import AdminGrafanaPage from '@/app/(admin)/admin/grafana/page';

const mocks = vi.hoisted(() => ({ getGrafanaHealth: vi.fn() }));
vi.mock('@pinvi/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pinvi/api-client')>()),
  adminApi: () => ({ getGrafanaHealth: mocks.getGrafanaHealth }),
}));

beforeEach(() => vi.clearAllMocks());

async function expectHealth(label: string, message: string) {
  render(<AdminGrafanaPage />);
  await waitFor(() =>
    expect(screen.getByTestId('admin-grafana-health-status').textContent).toBe(label),
  );
  expect(screen.getByTestId('admin-grafana-health-message').textContent).toContain(message);
}

describe('관리자 Grafana 상태 표시', () => {
  it('API가 준 상태를 그대로 보인다', async () => {
    mocks.getGrafanaHealth.mockResolvedValue({ status: 'ok', message: 'Grafana health 확인' });
    await expectHealth('정상', 'Grafana health 확인');
  });

  it('권한이 없어 받은 404는 강등이 아니라 권한 없음으로 보인다', async () => {
    mocks.getGrafanaHealth.mockRejectedValue(
      new ApiError('RESOURCE_NOT_FOUND', 'Not found.', 404),
    );
    await expectHealth('볼 권한이 없습니다', 'admin·operator 계정만 볼 수 있습니다');
  });

  it.each([
    ['서버 오류', new ApiError('INTERNAL_ERROR', 'error', 500)],
    ['API가 만들지 않은 404', new ApiError('HTTP_ERROR', 'Not Found', 404)],
    ['네트워크 오류', new TypeError('Failed to fetch')],
  ])('%s는 강등으로 보인다', async (_name, error) => {
    mocks.getGrafanaHealth.mockRejectedValue(error);
    await expectHealth('강등', 'Grafana health 확인 필요');
  });
});
