import { useState } from 'react';
import { ScrollText, Paperclip, Ellipsis } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { Pressable, Text, View } from 'react-native';
import type { AttachmentLibraryItem } from '@pinvi/schemas';
import { Body, Button, Muted } from './ui';

const scopes: Record<AttachmentLibraryItem['target_scope'], string> = {
  trip: '여행',
  day: '날짜',
  poi: '장소',
  curated_plan: '추천 계획',
  curated_poi: '추천 장소',
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export type FileAction = 'download' | 'confirm' | 'delete';

export function FileLibraryRow({
  item,
  action,
  disabled,
  onAction,
}: {
  item: AttachmentLibraryItem;
  action?: FileAction;
  disabled: boolean;
  onAction: (action: FileAction | null) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { ink } = usePalette();
  const Icon = item.content_type?.startsWith('image/') ? Paperclip : ScrollText;
  const confirming = action === 'confirm' || action === 'delete';
  return (
    <View className="gap-2 mb-0.5 rounded-pv-control bg-surface-soft pl-3 py-2">
      <View className="flex-row items-center gap-3">
        <View className="size-9 rounded-full bg-primary-tint items-center justify-center">
          <Icon size={20} color={ink} />
        </View>
        <View className="flex-1 gap-1">
          <Text
            numberOfLines={confirming || expanded ? undefined : 2}
            className="text-base font-semibold text-ink"
          >
            {item.original_filename}
          </Text>
          <Muted>
            {scopes[item.target_scope]} · {item.trip_title ?? item.poi_label ?? '—'} ·{' '}
            {formatBytes(item.byte_size)}
          </Muted>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={item.original_filename + ' 작업'}
          accessibilityState={{ expanded }}
          disabled={disabled || confirming}
          className="size-12 items-center justify-center"
          onPress={() => setExpanded(!expanded)}
        >
          <Ellipsis size={22} color={ink} />
        </Pressable>
      </View>
      {confirming ? (
        <View className="gap-2 rounded-md bg-error-bg p-3">
          <Body className="text-error-text">
            이 파일 연결을 삭제할까요? 삭제하면 되돌릴 수 없습니다.
          </Body>
          <View className="flex-row flex-wrap gap-2">
            <Button
              label="취소"
              variant="secondary"
              disabled={disabled}
              onPress={() => onAction(null)}
            />
            <Button
              label="삭제 확인"
              variant="danger"
              disabled={disabled}
              loading={action === 'delete'}
              onPress={() => onAction('delete')}
            />
          </View>
        </View>
      ) : (
        expanded && (
          <View className="flex-row flex-wrap gap-2">
            <Button
              label="다운로드"
              variant="secondary"
              disabled={disabled}
              loading={action === 'download'}
              onPress={() => onAction('download')}
            />
            <Button
              label="삭제"
              variant="danger"
              disabled={disabled}
              onPress={() => onAction('confirm')}
            />
          </View>
        )
      )}
    </View>
  );
}
