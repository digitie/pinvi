import { AdminSectionCard, type AdminSectionCardProps } from '@kor-travel/ui/admin-section-card';

/** 페이지 제목 아래에서 사용하므로 기존 관리자 제목 단계만 허용한다. */
export type SectionCardProps = Omit<AdminSectionCardProps, 'headingLevel'> & {
  headingLevel?: 2 | 3 | 4;
};

export function SectionCard(props: SectionCardProps) {
  return <AdminSectionCard {...props} />;
}
