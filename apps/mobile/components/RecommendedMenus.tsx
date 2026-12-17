import { Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { transportApi } from '@pinvi/api-client';
import { getRecommendedMenuNames, getUnmatchedMenuNames, type RestAreaFood } from '@pinvi/schemas';
import { apiClient } from '../lib/api';

/** 선택한 장소와 마커가 같은 교통 상태 ID를 가리키면 상세 캐시도 공유한다. */
export function TransportMenus({
  layer,
  featureId,
}: {
  layer: 'rest_area' | 'fuel_station';
  featureId: string;
}) {
  const { data } = useQuery({
    queryKey: ['transport', 'detail', layer, featureId],
    queryFn: ({ signal }) => transportApi(apiClient).detail(layer, featureId, { signal }),
    staleTime: 60_000,
    retry: false,
  });
  if (data?.item.layer !== layer || data.item.feature_id !== featureId) return null;
  return <RecommendedMenus food={data.food} paired={layer === 'fuel_station'} />;
}

export function RecommendedMenus({
  food,
  paired = false,
}: {
  food: RestAreaFood | null | undefined;
  paired?: boolean;
}) {
  const names = getRecommendedMenuNames(food);
  const unmatched = getUnmatchedMenuNames(food);
  if (!food || (!names.length && !unmatched.length)) return null;

  return (
    <View className="mt-2 gap-2">
      {paired ? (
        <Text className="text-xs font-pinvi-regular text-muted">{food.rest_area_name}</Text>
      ) : null}
      {names.length > 0 ? (
        <View className="gap-1 rounded-sm bg-surface-soft px-3 py-2.5">
          <Text accessibilityRole="header" className="text-sm font-pinvi-semibold text-ink">
            AI 추천 메뉴
          </Text>
          <MenuRows names={names} numbered />
          <Text className="text-xs font-pinvi-regular text-muted">
            메뉴 정보 · {food.attribution}
          </Text>
        </View>
      ) : null}
      {unmatched.length > 0 ? (
        <View className="gap-1 rounded-sm bg-warning-bg px-3 py-2.5">
          <Text
            accessibilityRole="header"
            className="text-sm font-pinvi-semibold text-warning-text"
          >
            AI 추천 · 공식 메뉴 미확인
          </Text>
          <MenuRows names={unmatched} />
          <Text className="text-xs font-pinvi-regular text-warning-text">
            판매 여부는 현장에서 확인해 주세요.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function MenuRows({ names, numbered = false }: { names: string[]; numbered?: boolean }) {
  return (
    <>
      {names.map((name, index) => (
        <View
          key={name}
          accessible
          accessibilityLabel={numbered ? `${index + 1}번 ${name}` : name}
          className="flex-row items-start gap-2"
        >
          {numbered ? (
            <Text className="min-w-4 text-sm font-pinvi-bold leading-6 text-cta-hover">
              {index + 1}.
            </Text>
          ) : (
            <Text className="text-sm font-pinvi-bold leading-6 text-warning-text">•</Text>
          )}
          <Text className="flex-1 text-sm font-pinvi-medium leading-6 text-body">{name}</Text>
        </View>
      ))}
    </>
  );
}
