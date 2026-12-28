// 두 클라이언트에서 로그인 후 홈 경로만 다르다.
export const appNavigation = [
  { href: '/home', label: '홈', icon: 'LayoutDashboard' },
  { href: '/trips', label: '여행', icon: 'CalendarDays' },
  { href: '/notice-plans', label: '추천', icon: 'Newspaper' },
  { href: '/map', label: '지도', icon: 'Map' },
  { href: '/files', label: '파일', icon: 'Paperclip' },
] as const;

export function isAppTabActive(pathname: string, href: string) {
  if (href === '/trips') return pathname === '/trips' || pathname === '/trips/trash';
  return pathname === href || pathname.startsWith(href + '/');
}
