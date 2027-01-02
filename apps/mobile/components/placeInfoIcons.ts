import {
  Accessibility,
  Award,
  Ban,
  Bus,
  CalendarCheck,
  CircleQuestionMark,
  FlameKindling,
  Flower2,
  HeartPulse,
  Info,
  Landmark,
  LandPlot,
  Mountain,
  Route,
  Tag,
  Tent,
  Trees,
  Users,
  type LucideIcon,
} from 'lucide-react-native';

/** 서버가 준 칸의 `id` → 아이콘. 모르는 칸은 기본 아이콘이다. */
const ICONS: Record<string, LucideIcon> = {
  'alert-check': CircleQuestionMark,
  'trail-controls': Ban,
  'park-controls': Info,
  wildfire: FlameKindling,
  'good-price': Tag,
  courses: Route,
  'trail-grade': Mountain,
  stays: CalendarCheck,
  'park-facilities': Tent,
  arboretum: Flower2,
  healing: HeartPulse,
  hotel: Accessibility,
  crowd: Users,
  'city-tour': Bus,
  halls: Landmark,
  mountain: Mountain,
  park: Trees,
  'heritage-zones': LandPlot,
};

export const PickIcon = Award;
export const infoIcon = (id: string): LucideIcon => ICONS[id] ?? Info;
/** 여행 일정의 장소 줄에 쓰는 표시의 `kind` → 아이콘. */
export const signIcon = (kind: string): LucideIcon =>
  kind === 'wildfire' ? FlameKindling : kind === 'trail_control' ? Ban : Info;
