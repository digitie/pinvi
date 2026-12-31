'use client';

import { UpLink } from '@/components/ui/UpLink';
import type { ComponentProps } from 'react';

/** 여행 화면에서 여행 목록으로 나간다. */
export function TripListLink(props: Omit<ComponentProps<typeof UpLink>, 'href'>) {
  return <UpLink href="/trips" {...props} />;
}
