'use client';

import { CallExplorer, createOpsCallAdapter } from '@kor-travel/ui/ops';
import { useState } from 'react';
import { opsNavLabel } from '@kor-travel/ui/ops';
import { AdminPage } from '@/components/admin/AdminPage';
import { FilterActions, FilterBar, FilterField } from '@/components/admin/filter-bar';
import { Button } from '@/components/admin/ui/button';
import { Input } from '@/components/admin/ui/input';
import { fetchCalls, fetchInbound, fetchOutbound, requestHref } from '@/lib/admin-ops';

const initial = { target: '', status: '', error: '' };

export default function AdminApiCallsPage() {
  const [draft, setDraft] = useState(initial);
  const [filters, setFilters] = useState(initial);

  return (
    <AdminPage title={opsNavLabel('calls')}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({
            target: draft.target.trim(),
            status: draft.status.trim(),
            error: draft.error.trim(),
          });
        }}
      >
        <FilterBar>
          <FilterField label="공급자" htmlFor="admin-api-provider">
            <Input
              id="admin-api-provider"
              value={draft.target}
              maxLength={64}
              onChange={(event) => setDraft({ ...draft, target: event.target.value })}
              data-testid="admin-api-calls-provider"
            />
          </FilterField>
          <FilterField label="HTTP 상태" htmlFor="admin-api-status">
            <Input
              id="admin-api-status"
              value={draft.status}
              inputMode="numeric"
              pattern="[1-5][0-9]{2}"
              onChange={(event) => setDraft({ ...draft, status: event.target.value })}
              data-testid="admin-api-calls-status"
            />
          </FilterField>
          <FilterField label="오류 유형" htmlFor="admin-api-error">
            <Input
              id="admin-api-error"
              value={draft.error}
              maxLength={200}
              onChange={(event) => setDraft({ ...draft, error: event.target.value })}
              data-testid="admin-api-calls-error"
            />
          </FilterField>
          <FilterActions>
            <Button type="submit" variant="outline" data-testid="admin-api-calls-submit">
              조회
            </Button>
          </FilterActions>
        </FilterBar>
      </form>
      <CallExplorer
        key={JSON.stringify(filters)}
        defaultTab="calls"
        {...createOpsCallAdapter({
          fetchOutbound,
          fetchCalls: ({ filters: calls, cursor, pageSize }, signal) =>
            fetchCalls(
              {
                target: calls.target ?? filters.target,
                status_code: filters.status,
                error_class: filters.error,
                cursor,
                page_size: pageSize,
              },
              signal,
            ),
          fetchInbound: ({ cursor, pageSize }, signal) =>
            fetchInbound({ cursor, page_size: pageSize }, signal),
        })}
        requestHref={requestHref}
      />
    </AdminPage>
  );
}
