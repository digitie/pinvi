'use client';
import { useState } from 'react';
import { searches, useSearch, resultRows, stamp, type Search } from '@/lib/mobility';
import { FeatureDetailModal } from './FeatureDetailModal';

export function MobilitySearch() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="focus-ring min-h-11 shrink-0 whitespace-nowrap rounded-full border border-hairline bg-canvas px-4 text-sm font-semibold text-ink"
        onClick={() => setOpen(true)}
      >
        주차·충전 검색
      </button>
      {open && (
        <FeatureDetailModal open title="전국 주차·충전 검색" onClose={() => setOpen(false)}>
          <SearchResults />
        </FeatureDetailModal>
      )}
    </>
  );
}
export function SearchResults() {
  const { draft, edit, dataset, change, page, search, notice, offset, move, reload } = useSearch();
  return (
    <div className="space-y-3 text-sm text-body">
      <div className="flex flex-wrap gap-1">
        {(Object.keys(searches) as Search[]).map((id) => (
          <button
            type="button"
            key={id}
            aria-pressed={dataset === id}
            onClick={() => change(id)}
            className="focus-ring min-h-11 rounded-full border border-hairline px-3 aria-pressed:bg-ink aria-pressed:text-canvas"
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
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-hairline bg-canvas px-3"
          aria-label="이름 또는 주소"
          placeholder="이름 또는 주소"
          maxLength={100}
          value={draft}
          onChange={(e) => edit(e.target.value)}
        />
        <button type="submit" className="min-h-11 rounded-lg bg-ink px-4 text-canvas">
          검색
        </button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {page === undefined ? (
        <p role="status">불러오는 중…</p>
      ) : page === null ? (
        <button type="button" className="min-h-11 underline" onClick={reload}>
          정보를 불러오지 못했습니다. 다시 시도
        </button>
      ) : (
        <>
          <p className="text-xs text-muted">
            수집 {stamp(page.collected_at)} · {offset / 20 + 1}쪽
          </p>
          {!page.items.length && <p>검색 결과가 없습니다.</p>}
          <div className="divide-y divide-hairline">
            {resultRows(page).map((row) => (
              <article className="space-y-1 py-3" key={row.id}>
                <h3 className="font-semibold text-ink">{row.name}</h3>
                {row.address && <p className="text-xs text-muted">{row.address}</p>}
                {[...new Set(row.facts)].map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </article>
            ))}
          </div>
          <div className="flex justify-between">
            {offset > 0 && (
              <button className="min-h-11 px-3" type="button" onClick={() => move(offset - 20)}>
                이전
              </button>
            )}
            {page.has_more && (
              <button
                type="button"
                className="ml-auto min-h-11 px-3"
                onClick={() => move(offset + 20)}
              >
                다음
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
