import { Loader2, type LucideIcon } from 'lucide-react';

/** 단추의 아이콘. 진행 중에는 같은 크기의 도는 표시로 바꿔 단추 폭이 흔들리지 않는다. */
export function PendingIcon({
  pending,
  icon: Icon,
  className,
}: {
  pending: boolean;
  icon: LucideIcon;
  className: string;
}) {
  return pending ? (
    <Loader2 className={`${className} animate-spin`} aria-hidden="true" />
  ) : (
    <Icon className={className} aria-hidden="true" />
  );
}
