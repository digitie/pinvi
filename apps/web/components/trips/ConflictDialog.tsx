'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';

export interface ConflictField {
  key: string;
  label: string;
  serverValue: string;
  myValue: string;
}

export interface ConflictDialogProps {
  title: string;
  description: string;
  fields: ConflictField[];
  saving?: boolean;
  /** 충돌 해결 저장 실패 — 다이얼로그가 열린 채 남으므로 모달 안에서 알린다(T-315 5차 리뷰). */
  error?: string | null;
  onApply: (selectedKeys: string[]) => void;
  onUseServer: () => void;
  onKeepEditing: () => void;
}

export function ConflictDialog({
  title,
  description,
  fields,
  saving = false,
  error = null,
  onApply,
  onUseServer,
  onKeepEditing,
}: ConflictDialogProps) {
  const allMineKeys = useMemo(() => fields.map((field) => field.key), [fields]);
  const [selectedMineKeys, setSelectedMineKeys] = useState<Set<string>>(() => new Set(allMineKeys));

  const [applyAll, setApplyAll] = useState(false);
  const savingAll = saving && applyAll;
  const savingSelection = saving && !applyAll;
  const selectedKeys = Array.from(selectedMineKeys);
  const canApply = selectedKeys.length > 0;

  const selectField = (key: string, source: 'server' | 'mine') => {
    setSelectedMineKeys((current) => {
      const next = new Set(current);
      if (source === 'mine') next.add(key);
      else next.delete(key);
      return next;
    });
  };

  return (
    // 편집 위의 충돌 창도 동일 common Radix 스택에 참여해 최상단만 키보드를 처리한다.
    <Dialog
      open
      onClose={onKeepEditing}
      size="lg"
      busy={saving}
      title={
        <span className="flex items-start gap-2" data-testid="conflict-title">
          <span className="mt-0.5 shrink-0 rounded-sm bg-error-bg p-1 text-error-text">
            <AlertTriangle className="size-4" aria-hidden="true" />
          </span>
          {title}
        </span>
      }
      description={description}
      testId="conflict-dialog"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onKeepEditing} disabled={saving}>
            직접 수정 계속
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={onUseServer}
            disabled={saving}
            data-testid="conflict-use-server"
          >
            서버 값 사용
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setApplyAll(true);
              onApply(allMineKeys);
            }}
            loading={savingAll}
            disabled={!savingAll && (saving || fields.length === 0)}
            data-testid="conflict-use-mine"
          >
            내 값 전체
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setApplyAll(false);
              onApply(selectedKeys);
            }}
            disabled={!savingSelection && (saving || !canApply)}
            loading={savingSelection}
            data-testid="conflict-apply-selected"
          >
            선택값 저장
          </Button>
        </>
      }
    >
      {error && (
        <p
          role="alert"
          data-testid="conflict-dialog-error"
          className="mb-3 rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text"
        >
          <ErrorText>{error}</ErrorText>
        </p>
      )}
      <div className="overflow-hidden rounded-sm border border-hairline">
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(72px,112px)_minmax(0,1fr)_minmax(0,1fr)] bg-surface-soft text-xs font-semibold text-muted">
          <span className="px-3 py-2">필드</span>
          <span className="px-3 py-2">서버 값</span>
          <span className="px-3 py-2">내 값</span>
        </div>
        <div className="divide-y divide-hairline">
          {fields.map((field) => {
            const mineSelected = selectedMineKeys.has(field.key);
            return (
              <div
                key={field.key}
                className="grid grid-cols-1 sm:grid-cols-[minmax(72px,112px)_minmax(0,1fr)_minmax(0,1fr)] text-sm"
              >
                <span className="px-3 py-3 text-xs font-semibold text-ink">{field.label}</span>
                <button
                  type="button"
                  aria-pressed={!mineSelected}
                  onClick={() => selectField(field.key, 'server')}
                  // 저장 중에는 선택도 얼린다 — 전송된 스냅샷과 화면이 갈리면 안 된다.
                  disabled={saving}
                  data-testid={`conflict-field-${field.key}-server`}
                  className={
                    mineSelected
                      ? 'min-h-12 px-3 py-2 text-left text-muted hover:bg-surface-soft disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent'
                      : 'min-h-12 bg-surface-soft px-3 py-2 text-left font-semibold text-ink ring-1 ring-inset ring-ink disabled:cursor-not-allowed disabled:opacity-60'
                  }
                >
                  <span className="block break-words">{field.serverValue}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={mineSelected}
                  onClick={() => selectField(field.key, 'mine')}
                  disabled={saving}
                  data-testid={`conflict-field-${field.key}-mine`}
                  className={
                    mineSelected
                      ? 'min-h-12 bg-surface-soft px-3 py-2 text-left font-semibold text-ink ring-1 ring-inset ring-ink disabled:cursor-not-allowed disabled:opacity-60'
                      : 'min-h-12 px-3 py-2 text-left text-muted hover:bg-surface-soft disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent'
                  }
                >
                  <span className="block break-words">{field.myValue}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}
