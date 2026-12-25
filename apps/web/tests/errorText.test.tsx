import { ErrorText } from '@kor-travel/ui/request-id-note';
import { ApiError } from '@pinvi/api-client';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  adminErrorText,
  adminFixedErrorText,
  publicErrorText,
  publicFixedErrorText,
} from '@/lib/errorText';

const error = (status: number, requestId?: string) =>
  new ApiError('ANY', '처리하지 못했습니다.', status, undefined, undefined, requestId);

describe('오류 문구의 요청 번호', () => {
  it('관리 화면은 어떤 서버 오류에도 번호를 붙인다', () => {
    expect(adminErrorText(error(409, 'req-1'), '실패')).toBe(
      '처리하지 못했습니다. (요청 번호 req-1)',
    );
    expect(adminErrorText(error(503, 'req-2'), '실패')).toContain('req-2');
  });

  it('이용자 화면은 5xx에만 번호를 붙인다', () => {
    expect(publicErrorText(error(500, 'req-1'), '실패')).toBe(
      '처리하지 못했습니다. (요청 번호 req-1)',
    );
    expect(publicErrorText(error(422, 'req-1'), '실패')).toBe('처리하지 못했습니다.');
  });

  it('문구가 정해진 오류에는 서버 문장 대신 번호만 붙인다', () => {
    expect(adminFixedErrorText(error(403, 'req-1'), '실패')).toBe('실패 (요청 번호 req-1)');
    expect(adminFixedErrorText(new Error('boom'), '실패')).toBe('실패');
    expect(publicFixedErrorText(error(502, 'req-1'), '실패')).toBe('실패 (요청 번호 req-1)');
    expect(publicFixedErrorText(error(429, 'req-1'), '실패')).toBe('실패');
    expect(publicFixedErrorText(new Error('boom'), '실패')).toBe('실패');
  });

  it('번호가 없거나 모양이 이상하면 문구만 주고, 서버 응답이 아니면 정한 문구를 준다', () => {
    expect(adminErrorText(error(500), '실패')).toBe('처리하지 못했습니다.');
    expect(adminErrorText(error(500, '<b>x</b>'), '실패')).toBe('처리하지 못했습니다.');
    expect(adminErrorText(new Error('boom'), '실패')).toBe('실패');
    expect(publicErrorText(null, '실패')).toBe('실패');
  });

  it('화면은 문구와 번호를 나눠 그리고 복사 단추를 둔다', () => {
    render(
      <p role="alert">
        <ErrorText>{adminErrorText(error(500, 'req-9'), '실패')}</ErrorText>
      </p>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('처리하지 못했습니다.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('(요청 번호');
    expect(screen.getByText('req-9')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '요청 번호 복사' })).toBeInTheDocument();
  });
});
