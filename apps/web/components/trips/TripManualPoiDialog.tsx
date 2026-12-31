'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { FormSelect } from '@/components/forms/FormSelect';
import { FormTextArea } from '@/components/forms/FormTextArea';
import { FormField } from '@/components/forms/FormField';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { emptyManualFields, type ManualFields, type ManualPlaceInput } from '@/lib/manualPoiCreate';
import { isAbortError } from '@/lib/abort';
import { apiClient } from '@/lib/api';
import { EXPLORE_CATEGORIES, type GeoCandidate, geoCandidateAddressLabel } from '@pinvi/domain';
import { geoApi } from '@pinvi/api-client';
import { Loader2 } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';

const DIALOG_LABEL = 'block text-sm font-semibold text-ink';

const categories = [
  { value: '', label: '선택 안 함' },
  ...EXPLORE_CATEGORIES.filter((item) => item.codes.length === 1).map((item) => ({
    value: item.codes[0],
    label: item.label,
  })),
  { value: '01040100', label: '박물관' },
  { value: '01040200', label: '미술관·갤러리' },
  { value: '01050000', label: '자연명소' },
  { value: '04010000', label: '온천' },
  { value: '05070000', label: '전통시장' },
  { value: '06010000', label: '주차장' },
  { value: '06030200', label: '지하철역' },
  { value: '06030300', label: '기차역' },
];

export function ManualPlaceFields({
  value,
  onChange,
  disabled,
}: {
  value: ManualFields;
  onChange: (value: ManualFields) => void;
  disabled?: boolean;
}) {
  const { isPrivate, note, category } = value;
  return (
    <div className="space-y-1">
      <FormSelect
        id="manual-category"
        label="카테고리"
        value={category}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, category: e.target.value })}
      >
        {categories.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </FormSelect>
      <FormTextArea
        id="manual-note"
        label="메모"
        rows={2}
        disabled={disabled}
        value={note}
        onChange={(e) => onChange({ ...value, note: e.target.value })}
      />
      <label className="flex min-h-12 items-center gap-2 text-sm font-semibold text-ink">
        <input
          type="checkbox"
          checked={isPrivate}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, isPrivate: e.target.checked })}
          className="size-5 accent-primary"
        />
        개인 장소
      </label>
      <p aria-live="polite" className="text-xs leading-relaxed text-muted">
        {isPrivate
          ? '자동 보강을 끕니다. 작성자가 동의하면 장소명과 주소(없으면 좌표)만 외부 AI에 보냅니다. 메모는 항상 제외합니다.'
          : '장소명과 주소(없으면 좌표), 카테고리와 메모에서 추린 장소 단서를 외부 AI에 보내 자동 보강합니다. 유료 검색은 월 2,000회 한도입니다. 자동 검색을 원치 않으면 개인 장소를 체크하세요.'}
      </p>
    </div>
  );
}

export interface TripManualPoiDialogProps {
  coord: { lon: number; lat: number };
  dayLabel: string;
  saving?: boolean;
  error?: string | null;
  onClose: () => void;
  onCreate: (input: ManualPlaceInput) => Promise<boolean>;
}

export function TripManualPoiDialog({
  coord,
  dayLabel,
  saving = false,
  error = null,
  onClose,
  onCreate,
}: TripManualPoiDialogProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const titleTouchedRef = useRef(false);
  const [fields, setFields] = useState(emptyManualFields);
  const [title, setTitle] = useState('');
  const [candidate, setCandidate] = useState<GeoCandidate | null>(null);
  const [addressLabel, setAddressLabel] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(true);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [titleError, setTitleError] = useState<string | null>(null);

  // 렌더 중 prop 변화에 맞춰 state 조정 패턴 — 좌표가 바뀔 때만 이전 조회 결과를 리셋한다.
  // 실제 조회(부수효과)는 아래 effect가 담당한다.
  const [syncedCoord, setSyncedCoord] = useState(coord);
  if (coord.lat !== syncedCoord.lat || coord.lon !== syncedCoord.lon) {
    setSyncedCoord(coord);
    setFields(emptyManualFields);
    setCandidate(null);
    setAddressLabel(null);
    setGeoError(null);
    setGeoLoading(true);
    setRetry(0);
  }

  const retryAddress = () => {
    if (geoLoading) return;
    setGeoError(null);
    setGeoLoading(true);
    setRetry((count) => count + 1);
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    void (async () => {
      try {
        const res = await geoApi(apiClient).reverse(
          // 지도에서 고른 지점이다 — 단말 위치가 아니므로 위치 동의를 요구하지 않는다(T-329).
          { lon: coord.lon, lat: coord.lat, radiusM: 200, coordSource: 'map_pick' },
          { signal: controller.signal },
        );
        if (!active) return;
        // 다시 조회 버튼이 사라지므로, 초점이 거기 있으면 이름 칸으로 옮긴다.
        if (retryRef.current && retryRef.current === document.activeElement) {
          titleRef.current?.focus();
        }
        const first = res.candidates[0] ?? null;
        const label = geoCandidateAddressLabel(first);
        setCandidate(first);
        setAddressLabel(label);
        if (label && !titleTouchedRef.current) setTitle(label);
      } catch (err) {
        if (!active) return;
        if (isAbortError(err)) return;
        setGeoError(publicErrorText(err, '주소를 확인하지 못했습니다.'));
      } finally {
        if (active) setGeoLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [coord.lat, coord.lon, retry]);

  const submit = async () => {
    const trimmed = title.trim();
    const effectiveTitle = trimmed || addressLabel;
    if (!effectiveTitle) {
      setTitleError('이름을 입력하세요.');
      titleRef.current?.focus();
      return;
    }
    setTitleError(null);
    await onCreate({
      title: effectiveTitle,
      ...fields,
      coord,
      addressLabel,
      candidate,
    });
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title="POI 생성"
      size="sm"
      busy={saving}
      // 주소에서 저절로 채운 이름은 쓴 내용이 아니다.
      unsaved={Boolean(
        fields.note.trim() ||
        fields.category ||
        fields.isPrivate ||
        (title.trim() && title !== addressLabel),
      )}
      initialFocusRef={titleRef}
      testId="manual-poi-dialog"
      footer={(requestClose) => (
        <>
          <Button variant="secondary" onClick={requestClose} disabled={saving}>
            취소
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={geoLoading}
            loading={saving}
            data-testid="manual-poi-submit"
          >
            생성
          </Button>
        </>
      )}
    >
      <div className="space-y-4">
        <div className="rounded-sm bg-surface-soft px-3 py-2 text-xs text-muted">
          <p className="font-semibold text-ink">{dayLabel}</p>
          <p className="mt-1 font-mono">
            {coord.lat.toFixed(5)}, {coord.lon.toFixed(5)}
          </p>
        </div>

        <PickedAddress
          label={addressLabel}
          error={geoError}
          loading={geoLoading}
          retrying={retry > 0 && geoLoading}
          retryDisabled={saving}
          retryRef={retryRef}
          onRetry={retryAddress}
        />

        <FormField
          ref={titleRef}
          id="manual-poi-title"
          label="이름"
          labelClassName={DIALOG_LABEL}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            titleTouchedRef.current = true;
          }}
          error={titleError ?? undefined}
          maxLength={200}
        />

        <ManualPlaceFields value={fields} onChange={setFields} disabled={saving} />
        {error && (
          <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
            <ErrorText>{error}</ErrorText>
          </p>
        )}
      </div>
    </Dialog>
  );
}

interface PickedAddressProps {
  label: string | null;
  error: string | null;
  loading: boolean;
  /** 실패한 뒤 다시 조회하는 중. */
  retrying: boolean;
  retryDisabled: boolean;
  retryRef: RefObject<HTMLButtonElement | null>;
  onRetry: () => void;
}

/** 고른 지점의 주소. 조회가 실패했으면 "결과 없음"과 다르게 말하고 다시 조회하게 한다. */
function PickedAddress({
  label,
  error,
  loading,
  retrying,
  retryDisabled,
  retryRef,
  onRetry,
}: PickedAddressProps) {
  const settled = label ?? (error ? '주소를 확인하지 못했습니다' : '주소 결과 없음');
  return (
    <div className="space-y-1">
      <p className={DIALOG_LABEL}>주소</p>
      <p
        className="min-h-12 rounded-sm border border-hairline bg-canvas px-3 py-2 text-sm text-body"
        data-testid="manual-poi-address"
        aria-busy={loading || undefined}
        aria-live="polite"
      >
        {loading ? '주소 확인 중…' : settled}
      </p>
      {(error || retrying) && (
        <div className="flex items-center justify-between gap-2">
          {error && (
            <p role="alert" className="text-xs text-error-text">
              <ErrorText>{error}</ErrorText>
            </p>
          )}
          {/* `loading`은 버튼을 disabled로 만들어 초점을 잃는다. 조회 중에는 모양과 상태만 바꾼다. */}
          <Button
            ref={retryRef}
            variant="secondary"
            size="sm"
            className="ml-auto shrink-0"
            disabled={retryDisabled}
            aria-busy={retrying || undefined}
            aria-disabled={retrying || retryDisabled || undefined}
            leadingIcon={retrying ? <Loader2 className="animate-spin" /> : undefined}
            onClick={onRetry}
          >
            다시 조회
          </Button>
        </div>
      )}
    </div>
  );
}
