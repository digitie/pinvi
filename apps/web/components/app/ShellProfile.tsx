'use client';

import { useEffect, useState } from 'react';
import { authApi } from '@pinvi/api-client';
import type { AuthUser } from '@pinvi/schemas';
import { TripProfileMenu } from '@/components/trips/TripProfileMenu';
import { sharedApiClient } from '@/lib/api';

export function ShellProfile() {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<Pick<AuthUser, 'nickname' | 'email'> | null>(null);

  useEffect(() => {
    if (!open || user) return;
    let current = true;
    // 메뉴를 먼저 열고 표시 정보만 보충한다. 세션 만료 시 로그인 이동은 본문에서 처리한다.
    void authApi(sharedApiClient)
      .me()
      .then(({ nickname, email }) => {
        if (current) setUser({ nickname, email });
      })
      .catch(() => {
        // 조회 실패 시 기본 아이콘과 메뉴를 유지한다.
      });
    return () => {
      current = false;
    };
  }, [open, user]);

  return <TripProfileMenu user={user} popover={{ open, onOpenChange: setOpen }} />;
}
