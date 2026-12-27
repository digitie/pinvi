export type TripScope = 'all' | 'owned' | 'joined';

export const tripScopes: { value: TripScope; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'owned', label: '내가 만든 여행' },
  { value: 'joined', label: '동행 여행' },
];
