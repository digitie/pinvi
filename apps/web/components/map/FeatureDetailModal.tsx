'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import type { ReactNode } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';

/**
 * 지도 위에 여는 고르기·검색 창(필터 상세, 겹친 장소 고르기, 주차장·충전소 검색)의 틀(ADR-056).
 * 장소와 교통 상세는 창이 아니라 지도를 막지 않는 `MapDetailPanel`이다.
 */
export interface FeatureDetailModalProps {
  /** true일 때만 렌더한다(controlled). */
  open: boolean;
  title: string;
  /** 제목 아래 보조 텍스트(카테고리/주소 등). */
  subtitle?: ReactNode;
  /** 제목 옆 표시(역의 노선 이름). */
  titleMark?: ReactNode;
  /** 제목과 닫기 버튼 사이의 동작(날씨 버튼). */
  headerAction?: ReactNode;
  /** true면 본문 대신 로딩 표시. */
  loading?: boolean;
  /** 있으면 본문 대신 에러 표시. */
  error?: ReactNode;
  onClose: () => void;
  /** 적용하지 않은 선택이 있는지. 닫기 전에 버릴지 묻는다. */
  unsaved?: boolean;
  /** kind별 detail-card 본문(T-309c에서 채움). */
  children?: ReactNode;
  /** 하단 고정 영역(외부 enrichment 출처 표기 + Kakao/Naver 링크 등). */
  footer?: ReactNode;
  /** e2e용 testid 접두어. 기본 'feature-detail-modal'. */
  testId?: string;
}

export function FeatureDetailModal({
  open,
  title,
  subtitle,
  titleMark,
  headerAction,
  loading = false,
  error,
  onClose,
  unsaved,
  children,
  footer,
  testId = 'feature-detail-modal',
}: FeatureDetailModalProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      unsaved={unsaved}
      // 이관 전 헤더와 동일하게 한 줄 유지 — 긴 POI명/주소가 본문 영역을 밀어내지 않는다.
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{title}</span>
          {titleMark}
        </span>
      }
      headerAction={headerAction}
      description={
        subtitle != null ? <span className="block truncate">{subtitle}</span> : undefined
      }
      variant="sheet"
      size="md"
      testId={testId}
      footer={
        footer != null ? (
          // 액션 행이 아니라 출처 캡션 — 폭을 채워 왼쪽 정렬로 읽히게 한다.
          <div className="w-full text-xs text-muted" data-testid={`${testId}-footer`}>
            {footer}
          </div>
        ) : null
      }
    >
      <FeatureDetailBody testId={testId} loading={loading} error={error}>
        {children}
      </FeatureDetailBody>
    </Dialog>
  );
}

/** 불러오는 중, 오류, 내용 가운데 하나. 창과 지도 상세 패널이 함께 쓴다. */
export function FeatureDetailBody({
  testId,
  loading = false,
  error,
  children,
}: {
  testId: string;
  loading?: boolean;
  error?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div data-testid={`${testId}-body`}>
      {loading ? (
        <div
          className="flex items-center gap-2 py-8 text-sm text-muted"
          data-testid={`${testId}-loading`}
          aria-busy="true"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          불러오는 중…
        </div>
      ) : error != null ? (
        <div
          className="flex items-start gap-2 py-6 text-sm text-error-text"
          data-testid={`${testId}-error`}
          role="alert"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{typeof error === 'string' ? <ErrorText>{error}</ErrorText> : error}</span>
        </div>
      ) : (
        children
      )}
    </div>
  );
}
