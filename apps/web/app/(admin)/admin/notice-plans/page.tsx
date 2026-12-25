'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { adminErrorText } from '@/lib/errorText';
import Link from 'next/link';
import { useMemo, useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { adminApi, queryKeys, type AdminNoticePlanListParams } from '@pinvi/api-client';
import { apiClient } from '@/lib/admin-api';
import type { NoticePlan } from '@pinvi/schemas';
import { Edit3, Plus, RefreshCw, Search } from 'lucide-react';
import { AdminPage } from '@/components/admin/AdminPage';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';
import { useServerSort } from '@/lib/admin/use-server-sort';
import { KorTravelMapCurationCollectionImportPanel } from '@/components/admin/KorTravelMapCurationCollectionImportPanel';
import { KorTravelMapCurationCutoverBackfillPanel } from '@/components/admin/KorTravelMapCurationCutoverBackfillPanel';
import { FilterActions, FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { NativeSelect } from '@/components/admin/ui/native-select';
import { NativeSelectOption } from '@/components/admin/ui/native-select-option';

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString('ko-KR') : '—';
}

export default function AdminNoticePlansPage() {
  const [q, setQ] = useState('');
  const [submittedQ, setSubmittedQ] = useState('');
  const [category, setCategory] = useState('');
  const [published, setPublished] = useState<'all' | 'true' | 'false'>('all');

  const sort = useServerSort('noticePlans', { key: 'updated_at', order: 'desc' });

  const params = useMemo<AdminNoticePlanListParams>(
    () => ({
      q: submittedQ || undefined,
      category: category || undefined,
      isPublished: published === 'all' ? undefined : published === 'true',
      limit: 100,
      ...sort.params,
    }),
    [category, published, submittedQ, sort.params],
  );

  const plansQuery = useQuery({
    queryKey: queryKeys.admin.noticePlans(params),
    queryFn: () => adminApi(apiClient).listNoticePlans(params),
    placeholderData: keepPreviousData,
  });

  const rows = plansQuery.data ?? [];
  const columns: AdminTableColumn<NoticePlan>[] = [
    {
      key: 'title',
      header: '제목',
      sortable: true,
      cell: (row) => (
        <div>
          <div className="font-medium">{row.title}</div>
          <div className="font-mono text-xs text-muted">{row.slug}</div>
        </div>
      ),
    },
    {
      key: 'category',
      header: '분류',
      sortable: true,
      cell: (row) => row.category,
    },
    {
      key: 'destination',
      header: '목적지',
      cell: (row) => row.destination ?? '—',
    },
    {
      key: 'published',
      header: '공개',
      sortable: true,
      sortKey: 'is_published',
      cell: (row) => (row.is_published ? '공개' : '초안'),
    },
    {
      key: 'period',
      header: '기간',
      cell: (row) => `${formatDate(row.starts_on)} - ${formatDate(row.ends_on)}`,
    },
    {
      key: 'action',
      header: '작업',
      cell: (row) => (
        <Link
          href={`/admin/notice-plans/${row.notice_plan_id}`}
          className="inline-flex h-8 items-center gap-1 rounded-sm border border-hairline px-2 text-xs font-semibold"
          data-testid={`admin-notice-edit-${row.notice_plan_id}`}
        >
          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
          편집
        </Link>
      ),
    },
  ];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmittedQ(q.trim());
  };

  return (
    <AdminPage
      title="추천 여행"
      description="관리자가 쓰거나 kor-travel-map에서 가져온 추천 여행을 관리합니다."
      actions={
        <Link
          href="/admin/notice-plans/new"
          className="inline-flex h-9 items-center gap-1 rounded-sm bg-cta hover:bg-cta-hover px-3 text-sm font-semibold text-on-primary"
          data-testid="admin-notice-new"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />새 추천 여행
        </Link>
      }
    >
      {/* 전환 전과 동일하게 select도 form 안이다 — 카테고리/공개 여부는 값이 바뀌는 즉시
          `params`에 반영되고(제출 불필요) 검색어만 제출로 확정된다. */}
      <form onSubmit={submit}>
        <FilterBar>
          <FilterField className="w-56" htmlFor="admin-notice-search" label="검색">
            <Input
              id="admin-notice-search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder="제목 / slug / 목적지"
              data-testid="admin-notice-search"
            />
          </FilterField>
          <FilterField className="w-36" htmlFor="admin-notice-category" label="카테고리">
            <Input
              id="admin-notice-category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder="분류"
              data-testid="admin-notice-category-filter"
            />
          </FilterField>
          <FilterField htmlFor="admin-notice-published" label="공개 여부">
            <NativeSelect
              id="admin-notice-published"
              value={published}
              onChange={(event) => setPublished(event.target.value as typeof published)}
              data-testid="admin-notice-published-filter"
            >
              <NativeSelectOption value="all">전체</NativeSelectOption>
              <NativeSelectOption value="true">공개</NativeSelectOption>
              <NativeSelectOption value="false">초안</NativeSelectOption>
            </NativeSelect>
          </FilterField>
          <FilterActions>
            <Button type="submit" variant="outline" data-testid="admin-notice-submit">
              <Search aria-hidden="true" />
              검색
            </Button>
            <Button variant="outline" onClick={() => void plansQuery.refetch()}>
              <RefreshCw aria-hidden="true" />
              새로고침
            </Button>
          </FilterActions>
        </FilterBar>
      </form>

      <KorTravelMapCurationCollectionImportPanel />
      <KorTravelMapCurationCutoverBackfillPanel />

      {plansQuery.isError && (
        <p role="alert" className="rounded-sm bg-error-bg px-3 py-2 text-sm text-error-text">
          <ErrorText>
            {adminErrorText(plansQuery.error, '추천 여행 목록을 불러오지 못했습니다.')}
          </ErrorText>
        </p>
      )}

      <AdminTable
        rows={rows}
        columns={columns}
        serverSort={sort.serverSort}
        rowKey={(row) => row.notice_plan_id}
        loading={plansQuery.isLoading}
        empty="추천 여행이 없습니다."
        rowTestId={(row) => `admin-notice-row-${row.notice_plan_id}`}
      />
    </AdminPage>
  );
}
