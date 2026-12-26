import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { AdminTable, type AdminTableColumn } from '@/components/admin/AdminTable';

interface Row {
  id: string;
  name: string;
  age: number;
}

const ROWS: Row[] = [
  { id: '1', name: 'Charlie', age: 30 },
  { id: '2', name: 'Alice', age: 20 },
  { id: '3', name: 'Bob', age: 25 },
];

const COLUMNS: AdminTableColumn<Row>[] = [
  { key: 'name', header: '이름', cell: (r) => r.name, sortable: true, sortValue: (r) => r.name },
  {
    key: 'age',
    header: '나이',
    cell: (r) => `${r.age}세`,
    sortable: true,
    sortValue: (r) => r.age,
    align: 'right',
  },
];

function dataRowFirstCells(): (string | null)[] {
  // 첫 행은 헤더(thead의 tr) → 제외.
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((tr) => within(tr).getAllByRole('cell')[0]?.textContent ?? null);
}

describe('AdminTable', () => {
  it('헤더와 셀을 렌더한다', () => {
    render(<AdminTable received columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /이름/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /나이/ })).toBeInTheDocument();
    expect(screen.getByText('Charlie')).toBeInTheDocument();
    expect(screen.getByText('20세')).toBeInTheDocument();
  });

  it('loading 상태를 표시한다', () => {
    render(<AdminTable received columns={COLUMNS} rows={[]} rowKey={(r) => r.id} loading />);
    expect(screen.getByText('불러오는 중…')).toBeInTheDocument();
  });

  it('새 목록을 받는 중임을 모바일 카드에서도 보인다', () => {
    render(
      <AdminTable
        received
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        mobileCard={(r) => <p>{r.name}</p>}
        updating
      />,
    );
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('새 목록을 받는 중…');
    // 화면 폭에 따라 숨는 상자 안에 두지 않는다.
    expect(status.closest('.hidden')).toBeNull();
    expect(status.closest('[aria-busy="true"]')).toContainElement(
      screen.getByTestId('admin-mobile-cards'),
    );
  });

  it('빈 상태 메시지를 표시한다', () => {
    render(<AdminTable received columns={COLUMNS} rows={[]} rowKey={(r) => r.id} empty="없음" />);
    expect(screen.getByText('없음')).toBeInTheDocument();
  });

  it('헤더 클릭으로 asc→desc 정렬하고 aria-sort를 갱신한다', () => {
    render(
      <AdminTable
        received
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        rowTestId={(r) => `row-${r.id}`}
        allRows
      />,
    );
    // 초기: 원본 순서
    expect(dataRowFirstCells()).toEqual(['Charlie', 'Alice', 'Bob']);

    const nameHeader = screen.getByRole('columnheader', { name: /이름/ });
    fireEvent.click(screen.getByTestId('admin-table-sort-name'));
    expect(dataRowFirstCells()).toEqual(['Alice', 'Bob', 'Charlie']);
    expect(nameHeader).toHaveAttribute('aria-sort', 'ascending');

    fireEvent.click(screen.getByTestId('admin-table-sort-name'));
    expect(dataRowFirstCells()).toEqual(['Charlie', 'Bob', 'Alice']);
    expect(nameHeader).toHaveAttribute('aria-sort', 'descending');
  });

  it('숫자 컬럼은 수치 정렬한다(문자열 정렬 아님)', () => {
    render(<AdminTable received columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} allRows />);
    fireEvent.click(screen.getByTestId('admin-table-sort-age'));
    // 20,25,30 → Alice, Bob, Charlie
    expect(dataRowFirstCells()).toEqual(['Alice', 'Bob', 'Charlie']);
  });

  it('받은 줄이 목록 전부가 아니면 정렬 단추를 두지 않는다', () => {
    render(<AdminTable received columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    expect(screen.queryByTestId('admin-table-sort-name')).not.toBeInTheDocument();
    expect(dataRowFirstCells()).toEqual(['Charlie', 'Alice', 'Bob']);
  });

  it('정렬 불가 컬럼은 헤더 버튼이 없고 aria-sort도 없다', () => {
    const cols: AdminTableColumn<Row>[] = [{ key: 'name', header: '이름', cell: (r) => r.name }];
    render(<AdminTable received columns={cols} rows={ROWS} rowKey={(r) => r.id} />);
    expect(screen.queryByTestId('admin-table-sort-name')).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '이름' })).not.toHaveAttribute('aria-sort');
  });

  it('rowTestId로 행을 노출하고 onRowClick을 호출한다', () => {
    let clicked: string | null = null;
    render(
      <AdminTable
        received
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        rowTestId={(r) => `row-${r.id}`}
        onRowClick={(r) => {
          clicked = r.id;
        }}
      />,
    );
    fireEvent.click(screen.getByTestId('row-2'));
    expect(clicked).toBe('2');
  });

  it('어디서 받은 줄인지 밝히지 않으면 형 검사가 막는다', () => {
    const props = { columns: COLUMNS, rows: ROWS, rowKey: (r: Row) => r.id };
    const error = { title: '목록을 불러오지 못했습니다', message: '' };
    // @ts-expect-error 실패를 알릴 값도 `received`도 없다.
    void (<AdminTable {...props} />);
    // @ts-expect-error 다시 시도가 빠졌다.
    void (<AdminTable {...props} isError error={error} />);
    void (<AdminTable {...props} isError error={error} onRetry={() => undefined} />);
  });

  it('받아 둔 줄이 있으면 다시 읽기에 실패해도 지우지 않는다', () => {
    render(
      <AdminTable
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(r) => r.id}
        isError
        error={{ title: '목록을 불러오지 못했습니다', message: '잠시 문제가 있습니다.' }}
        onRetry={() => undefined}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('잠시 문제가 있습니다.');
    expect(dataRowFirstCells()).toHaveLength(3);
  });
});
