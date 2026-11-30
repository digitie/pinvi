import { Text, View } from 'react-native';
import { TEMPORARILY_CLOSED_LABEL } from '@pinvi/domain';

/**
 * "현재 휴장" 배지(모바일) — 원천(고캠핑)이 운영 상태를 "휴장"이라고 밝힌 장소(ADR-085). 색만으로 뜻을 전하지 않도록
 * 글자로(테두리 배지) 보이고, "현재"가 언제 기준인지 기준일(`closureAsOfLabel` — "2026-11-21 기준")을 곁에 붙인다.
 * 기간·사유는 이용 안내 휴무 줄 원문이 맡는다.
 */
export function TemporarilyClosedBadge({
  asOf = null,
  testID,
}: {
  asOf?: string | null;
  testID: string;
}) {
  return (
    <View className="rounded-sm border border-error-text px-1.5 py-0.5" testID={testID}>
      <Text className="text-xs font-semibold text-error-text">
        {TEMPORARILY_CLOSED_LABEL}
        {asOf ? (
          <Text className="font-normal" testID={`${testID}-as-of`}>
            {` · ${asOf}`}
          </Text>
        ) : null}
      </Text>
    </View>
  );
}
