'use client';

import { authApi } from '@pinvi/api-client';
import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api';

export function useTripUserId() {
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void authApi(apiClient)
      .me()
      .then((me) => live && setUserId(me.user_id))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return userId;
}
