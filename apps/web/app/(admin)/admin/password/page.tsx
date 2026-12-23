'use client';

import { AdminFirstPasswordPage } from '@kor-travel/ui/settings-accounts';

/** 임시 비밀번호로 로그인한 관리자가 먼저 오는 화면. */
export default function AdminPasswordPage() {
  return <AdminFirstPasswordPage homePath="/admin" loginPath="/admin/login" />;
}
