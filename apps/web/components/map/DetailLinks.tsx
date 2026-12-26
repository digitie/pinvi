import { safeExternalUrl, telHref } from '@pinvi/domain';
import type { ReactNode } from 'react';

interface DetailLinkProps {
  className: string;
  testId?: string;
  children: ReactNode;
}

/** 전화 링크. 걸 번호를 찾지 못한 원문은 글자로만 보인다. */
export function PhoneLink({
  phone,
  className,
  testId,
  children,
}: DetailLinkProps & { phone: string }) {
  const href = telHref(phone);
  if (!href) return <span data-testid={testId}>{children}</span>;
  return (
    <a href={href} className={className} data-testid={testId}>
      {children}
    </a>
  );
}

/** 새 창으로 여는 외부 링크. 스킴이 없거나 http(s)가 아닌 주소는 글자로만 보인다(`safeExternalUrl`). */
export function ExternalLink({
  url,
  className,
  testId,
  children,
}: DetailLinkProps & { url: string }) {
  const href = safeExternalUrl(url);
  if (!href)
    return (
      <span className="block break-all" data-testid={testId}>
        {children}
      </span>
    );
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      data-testid={testId}
    >
      {children}
    </a>
  );
}
