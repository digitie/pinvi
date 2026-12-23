import { Text, View } from 'react-native';
import { OPERATION_UNCONFIRMED_LABEL, operationUnconfirmedReason } from '@pinvi/domain';

/** 90일 넘게 유가 자료에 나오지 않은 주유소(웹과 같은 문구). 폐업으로 확인된 것이 아니라 오류 색을 쓰지 않는다. */
export function OperationUnconfirmedBadge({ testID }: { testID: string }) {
  return (
    <View className="rounded-sm border border-border-strong px-1.5 py-0.5" testID={testID}>
      <Text className="text-xs font-semibold text-ink">{OPERATION_UNCONFIRMED_LABEL}</Text>
    </View>
  );
}

/** 장소 상세에서 쓰는 표시와 이유 한 줄. */
export function OperationUnconfirmedNotice({
  testID,
  phone,
}: {
  testID: string;
  phone: string | null | undefined;
}) {
  return (
    <View className="shrink items-start gap-1">
      <OperationUnconfirmedBadge testID={testID} />
      <Text className="text-xs text-body" testID={`${testID}-reason`}>
        {operationUnconfirmedReason(phone)}
      </Text>
    </View>
  );
}
