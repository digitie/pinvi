'use client';

import { useRecentAccount } from '@/lib/useRecentAccount';
import { dismissTopLayer } from '@kor-travel/ui/back-dismiss';
import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { EscapeBackLayer } from '@/lib/EscapeBackLayer';
import { isAbortError } from '@/lib/abort';
import { useMapSearchHistory } from '@pinvi/hooks';
import { apiClient, sharedApiClient } from '@/lib/api';
import { searchResultCategory } from '@/lib/searchResultCategory';
import { useImeSearch } from '@kor-travel/ui/use-ime-search';
import { useTypedBeforeReady } from '@kor-travel/ui/typed-before-ready';
import { authApi, geoApi } from '@pinvi/api-client';
import {
  MAP_SEARCH_MIN_CHARS as MIN_CHARS,
  MAP_SEARCH_MAX_CHARS,
  MAP_SEARCH_DELAY_MS as DEBOUNCE_MS,
  mapSearchEmpty,
  mapSearchParams,
  mapSearchSources,
  OPERATION_UNCONFIRMED_LABEL,
  routeSummaryLine,
} from '@pinvi/domain';
import type { PlaceSearchResult } from '@pinvi/schemas';
import { History, Bookmark, ExternalLink, Loader2, MapPin, Search, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface MapSearchBoxProps {
  /** `reopen`은 고르던 결과 목록을 다시 편다. 고른 것을 되돌릴 때 부른다. */
  onSelect: (result: PlaceSearchResult, reopen: () => void) => void;
  /** 좌표 없는 feature를 상세로 여는 호출부만 허용한다. 여행 POI 추가에는 좌표가 필요하다. */
  allowFeatureDetail?: boolean;
  className?: string;
  /**
   * 검색 시점의 지역 편향 bbox(`min_lon,min_lat,max_lon,max_lat`)를 돌려준다 — 여행 장소 범위 또는
   * 지금 지도 화면. 그 범위 안의 장소가 먼저 나온다(밖의 결과도 뒤에 남는다). 없으면 null.
   */
  getBias?: () => string | null;
  /**
   * `card`(기본): 패널 안 검색 줄(여행 지도). `floating`: 전체 화면 지도 위에 뜬 둥근 큰 검색창 — 검색 영역
   * landmark, 16px 입력(iOS 확대 방지), 오른쪽 보조 액션 자리(검색어 지우기·불러오는 중)를 갖는다.
   */
  variant?: 'card' | 'floating';
  /** 입력 안내이자 이름. 일자에 장소를 넣는 자리는 며칠차인지 적는다. */
  placeholder?: string;
}

type Source = PlaceSearchResult['source'];

// source별 표시 배지 — kakao/naver는 약관상 가시적 attribution이 필수(ADR-054 M19).
const SOURCE_META: Record<Source, { label: string; badgeClass: string; icon: 'pin' | 'bookmark' }> =
  {
    feature: {
      label: mapSearchSources.feature,
      badgeClass: 'bg-surface-soft text-muted',
      icon: 'pin',
    },
    my_poi: {
      label: mapSearchSources.my_poi,
      badgeClass: 'bg-surface-strong text-ink',
      icon: 'bookmark',
    },
    address: {
      label: mapSearchSources.address,
      badgeClass: 'bg-surface-soft text-muted',
      icon: 'pin',
    },
    kakao: { label: mapSearchSources.kakao, badgeClass: 'bg-source-kakao text-ink', icon: 'pin' },
    naver: { label: mapSearchSources.naver, badgeClass: 'bg-source-naver text-ink', icon: 'pin' },
  };

// 검색 줄 모양. card는 2026-11-29 전과 같다(여행 지도), floating은 전체 화면 지도 위 둥근 큰 검색창.
const VARIANT_LOOK: Record<
  NonNullable<MapSearchBoxProps['variant']>,
  { form: string; icon: string; input: string; error: string; list: string }
> = {
  card: {
    form: 'flex items-center gap-1.5 min-h-12 rounded-full bg-canvas pr-0.5 pl-4 shadow-card has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus',
    icon: 'h-4 w-4 shrink-0 text-muted',
    input: 'min-h-12 w-full min-w-0 bg-transparent text-base text-ink outline-hidden',
    error: 'mt-1 rounded-sm bg-error-bg px-2 py-1 text-xs text-error-text',
    list: 'mt-1 max-h-64 overflow-auto rounded-sm border border-hairline bg-canvas shadow-card',
  },
  floating: {
    form: 'flex min-h-12 items-center gap-2 rounded-full bg-canvas pr-0.5 pl-4 shadow-card has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-focus',
    icon: 'size-5 shrink-0 text-ink',
    input:
      'min-h-12 w-full min-w-0 bg-transparent text-base text-ink outline-hidden placeholder:text-muted',
    error: 'mt-2 rounded-md bg-error-bg px-3 py-2 text-xs text-error-text shadow-card',
    list: 'mt-2 max-h-64 overflow-auto rounded-md border border-hairline bg-canvas py-1 shadow-card',
  },
};

/**
 * 검색 줄 오른쪽 보조 액션 자리 — 불러오는 중이면 스피너, floating에서 검색어가 있으면 지우기 버튼. floating은
 * 같은 자리(48px)를 차지해 상태가 바뀌어도 입력 폭이 흔들리지 않는다.
 */
function SearchTrailingSlot({
  loading,
  floating,
  canClear,
  onClear,
}: {
  loading: boolean;
  floating: boolean;
  canClear: boolean;
  onClear: () => void;
}) {
  if (loading) {
    return (
      <span className={`flex shrink-0 items-center justify-center ${floating ? 'size-12' : ''}`}>
        <Loader2 className="h-4 w-4 animate-spin text-muted" aria-hidden="true" />
      </span>
    );
  }
  if (!floating || !canClear) return null;
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label="검색어 지우기"
      title="검색어 지우기"
      data-testid="map-search-clear"
      className="focus-ring flex size-12 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-soft hover:text-ink"
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  );
}

function resultKey(r: PlaceSearchResult, index: number): string {
  return `${r.source}-${r.feature_id ?? r.poi_id ?? r.external_id ?? index}`;
}

const historyStorage = () => window.localStorage;

async function lookupAccount() {
  return (await authApi(sharedApiClient).me()).user_id;
}

function RecentTerms({
  terms,
  className,
  onClear,
  onPick,
  onRemove,
}: {
  terms: readonly string[];
  className: string;
  onClear: () => void;
  onPick: (term: string) => void;
  onRemove: (term: string) => void;
}) {
  return (
    <section
      aria-label="최근 검색어"
      className={className}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="flex items-center justify-between pl-3 text-sm font-semibold text-ink">
        최근 검색어
        <button
          type="button"
          className="focus-ring min-h-12 px-3 text-xs text-muted"
          onClick={onClear}
        >
          전체 삭제
        </button>
      </div>
      {terms.map((term) => (
        <div key={term} className="flex items-center">
          <button
            type="button"
            className="focus-ring min-h-12 min-w-0 flex-1 truncate px-3 text-left text-sm text-ink hover:bg-surface-soft"
            onClick={() => onPick(term)}
          >
            <History className="mr-3 inline size-4 text-muted" aria-hidden="true" />
            {term}
          </button>
          <button
            type="button"
            aria-label={term + ' 삭제'}
            className="focus-ring flex size-12 items-center justify-center text-muted"
            onClick={() => onRemove(term)}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </section>
  );
}

export function MapSearchBox({
  onSelect,
  allowFeatureDetail = false,
  className,
  getBias,
  variant = 'card',
  placeholder = '장소·주소 검색',
}: MapSearchBoxProps) {
  const floating = variant === 'floating';
  const look = VARIANT_LOOK[variant];
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [initial, setInitial] = useState('');
  const [focused, setFocused] = useState(false);
  const { account, refresh } = useRecentAccount(lookupAccount, true);
  const history = useMapSearchHistory(account, historyStorage, MIN_CHARS, MAP_SEARCH_MAX_CHARS);
  const composing = useRef(false);
  const restoreInput = useRef(false);
  const edit = useRef(0);
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  // 뒤로 가기나 Escape로 결과 목록만 접었다. 검색칸을 다시 누르면 편다.
  const [folded, setFolded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchAbort = useRef<AbortController | null>(null);
  // 최신 편향 함수를 검색 시점에 읽는다(runSearch는 안정 참조라 prop을 직접 닫으면 낡는다).
  const getBiasRef = useRef(getBias);
  useEffect(() => {
    getBiasRef.current = getBias;
  }, [getBias]);

  const runSearch = useCallback(async (term: string) => {
    // 직전 검색을 취소하고(서버 작업·커넥션 낭비 방지), 이 controller가 최신일 때만 상태 반영.
    searchAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    setLoading(true);
    setError(null);
    setFolded(false);
    try {
      // 서버가 internal(feature/address/my_poi) → kakao → naver 순으로 정렬해 준다(순서 유지).
      const res = await geoApi(apiClient).searchPlaces(
        mapSearchParams(term, getBiasRef.current?.() ?? null),
        { signal: controller.signal },
      );
      if (controller.signal.aborted || searchAbort.current !== controller) return;
      setResults(res.results);
      if (res.results.length === 0) {
        // 장소나 주소 조회가 답하지 못했으면 "없음"이라고 말할 수 없다. 붐빌 때만이 아니라 조회 설정이
        // 없을 때도 실리므로 다시 하면 된다고 하지 않는다. kakao·naver는 키가 없으면 늘 실려 보지 않는다.
        setError(mapSearchEmpty(res));
      }
    } catch (err) {
      if (isAbortError(err) || searchAbort.current !== controller) return;
      setError(publicErrorText(err, '검색에 실패했습니다.'));
    } finally {
      setLoading((current) => (searchAbort.current === controller ? false : current));
    }
  }, []);

  const invalidate = () => {
    searchAbort.current?.abort();
    searchAbort.current = null;
    setResults([]);
    setError(null);
    setLoading(false);
  };
  const search = () => {
    const term = inputRef.current?.value.trim() ?? '';
    if (term.length >= MIN_CHARS) void runSearch(term);
  };
  const { inputKey, inputProps, cancel } = useImeSearch({
    value: initial,
    resetKey,
    delayMs: DEBOUNCE_MS,
    // 이전 요청을 즉시 폐기하므로 A→B→A도 새 검색이다. 중복 판정은 편집 번호로 한다.
    normalize: () => String(edit.current),
    onDraftChange: () => {
      edit.current += 1;
      invalidate();
    },
    onCommit: search,
  });
  useTypedBeforeReady(inputRef, inputProps.value, inputProps.onChange);

  useEffect(() => () => searchAbort.current?.abort(), []);
  useLayoutEffect(() => {
    if (restoreInput.current) inputRef.current?.focus();
    restoreInput.current = false;
  }, [resetKey]);

  const reset = (focus: boolean, value = '') => {
    setInitial(value);
    setFocused(focus);
    cancel();
    composing.current = false;
    restoreInput.current = focus;
    invalidate();
    setResetKey((key) => key + 1);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (composing.current) return;
    cancel();
    history.save(inputRef.current?.value.trim() ?? '');
    search();
  };

  const handlePick = (result: PlaceSearchResult) => {
    const term = inputProps.value;
    const picked = edit.current;
    history.save(term.trim());
    onSelect(result, () => {
      // 고른 뒤 새로 쓰던 검색어가 있으면 그것을 남긴다.
      if (edit.current !== picked) return;
      reset(false, term);
      setResults(results);
      setFolded(false);
    });
    reset(false);
  };

  const recentShown = focused && !inputProps.value.trim() && history.terms.length > 0;
  const resultsShown = results.length > 0 && !folded;
  const fold = () => {
    setFolded(true);
    inputRef.current?.blur();
    setFocused(false);
  };

  return (
    <div
      className={className}
      data-testid="map-search"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <EscapeBackLayer open={recentShown || resultsShown} onDismiss={fold} />
      {/* data-map-fit-anchor: 여행 지도 맞춤 여백은 이 입력 줄 아래까지만 피한다(결과 목록 제외). */}
      <form
        onSubmit={submit}
        role={floating ? 'search' : undefined}
        aria-label={floating ? '지도 검색' : undefined}
        className={look.form}
        data-map-fit-anchor=""
      >
        <Search className={look.icon} aria-hidden="true" />
        <input
          ref={inputRef}
          maxLength={MAP_SEARCH_MAX_CHARS}
          key={inputKey}
          {...inputProps}
          autoComplete="off"
          onFocus={() => {
            if (!focused) refresh();
            setFocused(true);
            setFolded(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || composing.current) return;
            if (recentShown || resultsShown) {
              event.preventDefault();
              dismissTopLayer();
            } else event.currentTarget.blur();
          }}
          onCompositionStart={() => {
            composing.current = true;
            inputProps.onCompositionStart();
          }}
          onCompositionEnd={(event) => {
            composing.current = false;
            inputProps.onCompositionEnd(event);
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          enterKeyHint={floating ? 'search' : undefined}
          className={look.input}
        />
        <SearchTrailingSlot
          loading={loading}
          floating={floating}
          canClear={inputProps.value !== ''}
          onClear={() => reset(true)}
        />
      </form>
      {recentShown && (
        <RecentTerms
          terms={history.terms}
          className={look.list}
          onClear={history.clear}
          onPick={(term) => {
            reset(true, term);
            history.save(term);
            void runSearch(term);
          }}
          onRemove={(term) => {
            inputRef.current?.focus();
            history.remove(term);
          }}
        />
      )}
      {error && (
        <p role="alert" className={look.error}>
          <ErrorText>{error}</ErrorText>
        </p>
      )}
      {resultsShown && (
        <ul className={look.list}>
          {results.map((result, index) => {
            const meta = SOURCE_META[result.source];
            // 등산 코스 등 경로는 거리·소요시간 줄을 더한다(Map ADR-128). 이름이 같은 코스를 가르도록
            // 주소(출발점 역지오)는 그 아래 줄에 그대로 둔다.
            const routeLine = result.kind === 'route' ? routeSummaryLine(result.route) : null;
            const secondary =
              result.road_address ??
              result.address ??
              // 장소의 분류는 이름 옆에 이미 있다.
              (result.source === 'feature' ? null : searchResultCategory(result));
            const isExternal = result.source === 'kakao' || result.source === 'naver';
            // §5.2(HARD): kakao/naver 행은 가시적 attribution 배지 + provider_url back-link 필수.
            // 앵커를 pick 버튼 안에 중첩하면 invalid HTML이므로 형제 요소로 둔다.
            const backLink = isExternal && result.provider_url ? result.provider_url : null;
            const canOpenDetail = allowFeatureDetail && !!result.feature_id;
            return (
              <li key={resultKey(result, index)} className="flex items-stretch">
                <button
                  type="button"
                  disabled={!result.coord && !canOpenDetail}
                  onClick={() => handlePick(result)}
                  className="flex min-w-0 flex-1 items-start gap-2 px-3 py-2 text-left hover:bg-surface-soft disabled:cursor-default disabled:opacity-60"
                  data-testid={`map-search-result-${result.source}`}
                >
                  {meta.icon === 'bookmark' ? (
                    <Bookmark className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  ) : (
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-ink">{result.name}</span>
                      <span
                        className={`shrink-0 rounded-sm px-1 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                      >
                        {(result.source === 'feature' && result.category_label) || meta.label}
                      </span>
                    </span>
                    {!result.coord && (
                      <span className="block text-xs text-muted">
                        {canOpenDetail ? '상세 보기' : '위치 정보 없음'}
                      </span>
                    )}
                    {routeLine && (
                      <span
                        className="block text-xs text-muted"
                        data-testid="map-search-result-route-summary"
                      >
                        {routeLine}
                      </span>
                    )}
                    {result.operation_unconfirmed && (
                      <span className="block text-xs font-semibold text-ink">
                        {OPERATION_UNCONFIRMED_LABEL}
                      </span>
                    )}
                    {secondary && (
                      <span className="block truncate text-xs text-muted">{secondary}</span>
                    )}
                  </span>
                </button>
                {backLink && (
                  <a
                    href={backLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => event.stopPropagation()}
                    className="flex shrink-0 items-center px-2 text-muted hover:text-ink"
                    aria-label={`${meta.label}에서 열기`}
                    data-testid={`map-search-backlink-${result.source}`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
