import { expect, it } from 'vitest';
import { buildDsrRequestDetails, buildReportEvidence } from '@pinvi/domain';

it('개인정보 요청은 입력하지 않은 값과 예약 키를 보내지 않는다', () => {
  expect(
    buildDsrRequestDetails({ scope: 'profile', periodFrom: '', periodTo: '', note: ' ' }),
  ).toEqual({ scope: 'profile' });
  expect(
    buildDsrRequestDetails({
      scope: 'trips',
      periodFrom: '2026-02-01',
      periodTo: '2026-02-15',
      note: ' 정정 ',
    }),
  ).toEqual({ scope: 'trips', period_from: '2026-02-01', period_to: '2026-02-15', note: '정정' });
});
it('신고 증빙은 빈 값을 제외하고 공백을 정리한다', () => {
  expect(buildReportEvidence({ field: '', url: '', note: ' ' })).toEqual({ source: 'user_report' });
  expect(
    buildReportEvidence({ field: 'title', url: ' https://example.org ', note: ' 확인 ' }),
  ).toEqual({ source: 'user_report', field: 'title', url: 'https://example.org', note: '확인' });
});
