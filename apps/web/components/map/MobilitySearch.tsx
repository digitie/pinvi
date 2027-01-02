'use client';
import { useLayoutEffect, useRef } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { detailLines, type MobilityDetail } from '@pinvi/hooks/mobility';
import { searches, useSearch, stamp, type Search } from '@/lib/mobility';
import { useBackDismiss } from '@kor-travel/ui/back-dismiss';
import { useDetailSteps } from '@/lib/useDetailSteps';
import { MapDetailPanel } from './DetailPanel';
import { FeatureDetailModal } from './FeatureDetailModal';
import { FuelStationActions } from './FuelStationActions';
import './fuel-detail.css';

function focusBack(button: HTMLButtonElement | null) {
  button?.closest('[data-mobility-detail]')?.scrollIntoView?.({ block: 'start' });
  button?.focus();
  if (button) button.scrollIntoView?.({ block: 'nearest' });
}

/** 지도의 졸음쉼터 상세. */
export function MobilityPanel({ item, onClose }: { item: MobilityDetail; onClose: () => void }) {
  return (
    <MapDetailPanel
      steps={useDetailSteps(item.id)}
      title={item.name}
      onClose={onClose}
      testId="mobility-detail"
    >
      <MobilityDetailContent item={item} />
    </MapDetailPanel>
  );
}

function MobilityDetailContent({ item, onBack }: { item: MobilityDetail; onBack?: () => void }) {
  // 검색 결과에서 연 상세는 뒤로 가기로 목록에 돌아간다. 창 안에서 불러야 창보다 먼저 닫힌다.
  useBackDismiss({ open: onBack != null, onDismiss: () => onBack?.() });
  return (
    <div
      key={item.id}
      data-mobility-detail=""
      className="space-y-3 text-sm text-body [overflow-wrap:anywhere]"
    >
      <div className="fuel-summary">
        {onBack && (
          <button
            type="button"
            ref={focusBack}
            className="focus-ring inline-flex min-h-12 items-center font-semibold"
            onClick={onBack}
          >
            <ArrowLeft size={16} aria-hidden />
            목록으로
          </button>
        )}
        <div className="min-w-0 flex flex-wrap items-center gap-2">
          <span className="font-semibold">{item.category}</span>
          {item.facts[0] && <p className="font-bold text-primary">{item.facts[0]}</p>}
        </div>
      </div>
      <p className="text-xs text-muted">수집 {item.collected} · 수집 당시 기준</p>
      <FuelStationActions
        category={item.category}
        item={{ name: item.name, address: { road: item.address }, coord: item.coord }}
      />
      {detailLines(item.facts.slice(1)).map(({ text: fact, key }) => (
        <p key={key} className="border-b border-hairline py-2">
          {fact}
        </p>
      ))}
      <section className="fuel-contact">
        <h3 className="font-semibold">{item.category} 정보</h3>
        <dl>
          <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-2">
            <dt className="text-muted">이름</dt>
            <dd className="select-text">{item.name}</dd>
          </div>
          {item.address && (
            <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-2">
              <dt className="text-muted">주소</dt>
              <dd className="select-text">{item.address}</dd>
            </div>
          )}
        </dl>
      </section>
    </div>
  );
}

/** 상세에서 목록으로 돌아오면 눌렀던 결과에 초점을 잇는다. 상세를 보는 동안에는 닫기도 뒤로 가기처럼 목록으로 돌아간다. */
function useDetailOverList(selected: boolean, toList: () => void, onClose: () => void) {
  const list = useRef<HTMLDivElement>(null);
  const previous = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!selected && previous.current && list.current) {
      const button = Array.from(
        list.current.querySelectorAll<HTMLButtonElement>('[data-result-id]'),
      ).find((el) => el.dataset.resultId === previous.current);
      (button ?? list.current.querySelector('input'))?.focus();
      previous.current = null;
    }
  }, [selected]);
  return { list, previous, close: selected ? toList : onClose };
}

export function MobilitySearch({
  onClose,
  initial,
}: {
  onClose: () => void;
  initial?: Parameters<typeof useSearch>[0];
}) {
  const {
    draft,
    edit,
    dataset,
    change,
    page,
    search,
    notice,
    offset,
    move,
    reload,
    unpublished,
    results,
    selected,
    selectResult,
  } = useSearch(initial);
  const toList = () => selectResult(null);
  const { list, previous, close } = useDetailOverList(selected != null, toList, onClose);
  return (
    <FeatureDetailModal
      open
      title={selected?.name ?? '전국 주차·충전·뱃길 검색'}
      onClose={close}
      testId="mobility-detail"
    >
      {selected ? (
        <MobilityDetailContent item={selected} onBack={toList} />
      ) : (
        <div ref={list} className="space-y-3 text-sm text-body">
          <div className="flex flex-wrap gap-1">
            {(Object.keys(searches) as Search[]).map((id) => (
              <button
                type="button"
                key={id}
                aria-pressed={dataset === id}
                onClick={() => change(id)}
                className="focus-ring min-h-12 rounded-full border border-hairline px-3 aria-pressed:bg-ink aria-pressed:text-canvas"
              >
                {searches[id]}
              </button>
            ))}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
          >
            <input
              className="min-h-12 min-w-0 flex-1 rounded-lg border border-muted bg-canvas px-3"
              aria-label="이름 또는 주소"
              placeholder="이름 또는 주소"
              maxLength={100}
              value={draft}
              onChange={(e) => edit(e.target.value)}
            />
            <button type="submit" className="min-h-12 rounded-lg bg-ink px-4 text-canvas">
              검색
            </button>
          </form>
          {notice && <p role="status">{notice}</p>}
          {page === undefined ? (
            <p role="status">불러오는 중…</p>
          ) : unpublished ? (
            <div>
              <p role="status">실시간 주차 여유 정보가 아직 제공되지 않습니다.</p>
              <button
                type="button"
                className="min-h-12 underline"
                onClick={() => change('parking')}
              >
                일반 주차장 검색
              </button>
            </div>
          ) : page === null ? (
            <button type="button" className="min-h-12 underline" onClick={reload}>
              정보를 불러오지 못했습니다. 다시 시도
            </button>
          ) : (
            <>
              <p className="text-xs text-muted">
                수집 {stamp(page.collected_at)} · {offset / 20 + 1}쪽
              </p>
              {!page.items.length && <p>검색 결과가 없습니다.</p>}
              <div className="divide-y divide-hairline">
                {results.map((row) => (
                  <button
                    type="button"
                    key={row.id}
                    data-result-id={row.id}
                    className="focus-ring grid w-full gap-1 py-3 text-left [overflow-wrap:anywhere]"
                    onClick={() => {
                      previous.current = row.id;
                      selectResult(row.id);
                    }}
                  >
                    <span className="flex items-center justify-between gap-2 font-semibold text-ink">
                      {row.name}
                      <ChevronRight size={18} aria-hidden className="shrink-0" />
                    </span>
                    {row.address && <span className="text-xs text-muted">{row.address}</span>}
                    {row.facts[0] && <span>{row.facts[0]}</span>}
                  </button>
                ))}
              </div>
              <div className="flex justify-between">
                {offset > 0 && (
                  <button className="min-h-12 px-3" type="button" onClick={() => move(offset - 20)}>
                    이전
                  </button>
                )}
                {page.has_more && (
                  <button
                    type="button"
                    className="ml-auto min-h-12 px-3"
                    onClick={() => move(offset + 20)}
                  >
                    다음
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </FeatureDetailModal>
  );
}
