export const mapStyleOptions = [
  { value: 'auto', label: '자동' },
  { value: 'base', label: '밝은 지도' },
  { value: 'midnight', label: '어두운 지도' },
  { value: 'satellite', label: '위성 지도' },
  { value: 'hybrid', label: '위성 + 도로' },
  { value: 'gray', label: '회색 지도' },
] as const;

export type MapStyleChoice = (typeof mapStyleOptions)[number]['value'];
export function parseMapStyle(value: unknown): MapStyleChoice {
  return mapStyleOptions.find((option) => option.value === value)?.value ?? 'auto';
}
export function resolveMapStyle(choice: MapStyleChoice, dark: boolean) {
  if (choice === 'auto') return dark ? 'midnight' : 'base';
  return choice;
}
