## 2026-12-17 (claude) — 쓰지 않던 관리자 셸 부분 이식(admin-shell-parts) 삭제

- `components/admin/admin-shell-parts.tsx`(T-356 KTM 부분 이식: skip link·헤더 밴드·rail 그리드)는 관리 layout이 common
  `@kor-travel/ui/admin-shell` `AdminShell`로 옮긴 뒤 `ADMIN_MAIN_CONTENT_ID` 상수 하나만 쓰였다. skip link·`<main>` id·
  `tabIndex`는 common `AdminShell`(`mainId`)이 그린다. 상수를 layout으로 옮기고 파일과, 그 파일만 쓰던 breadcrumb 재수출
  (`components/admin/ui/breadcrumb.tsx`)을 지웠다. 화면 동작 변화 없음(`#admin-main-content` 그대로).
