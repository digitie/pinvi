'use client';

import { authApi } from '@pinvi/api-client';
import type { AuthUser } from '@pinvi/schemas';
import { CircleUserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiClient } from '@/lib/api';

type Person = Pick<AuthUser, 'nickname' | 'email'> &
  Partial<Pick<AuthUser, 'has_avatar' | 'user_id'>>;
export function AccountAvatar({ user, large = false }: { user: Person | null; large?: boolean }) {
  const [image, setImage] = useState<{ id: string; url: string } | null>(null);
  const id = user?.has_avatar ? user.user_id : undefined;
  useEffect(() => {
    if (!id) return;
    let current = true;
    void authApi(apiClient)
      .getAvatarDownloadUrl()
      .then((avatar) => {
        const url = avatar.public_url ?? avatar.download_url;
        if (current && url) setImage({ id, url });
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [id]);
  const name = user?.nickname?.trim() || user?.email.split('@')[0] || '내 계정';
  return (
    <span
      aria-hidden="true"
      className={
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-tint font-bold text-cta ' +
        (large ? 'size-12 text-xl' : 'size-[34px]')
      }
    >
      {image && id === image.id ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt=""
          src={image.url}
          referrerPolicy="no-referrer"
          onError={() => setImage(null)}
          className="size-full object-cover"
        />
      ) : user ? (
        Array.from(name)[0]?.toUpperCase()
      ) : (
        <CircleUserRound className="size-5" />
      )}
    </span>
  );
}
