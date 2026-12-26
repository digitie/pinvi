import type { ReactNode, Ref } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, Text, View } from 'react-native';
import { buildMapLinks } from '@pinvi/domain';
import { MAP_APP_NAME, openMapLink } from '../lib/mapApps';
import { Card, Muted, Subheading } from './ui';

/** 주유소와 교통 시설이 공유하는 지도 하단 카드. */
export function TransportCard({
  title,
  category,
  coord,
  onClose,
  scrollRef,
  onScrollY,
  children,
}: {
  title: string;
  category?: string;
  coord?: { lat: number; lon: number } | null;
  onClose: () => void;
  onScrollY?: (offset: number) => void;
  scrollRef?: Ref<ScrollViewInstance>;
  children: ReactNode;
}) {
  return (
    <Card className="shrink gap-1">
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Subheading>{title}</Subheading>
          {category ? <Muted>{category}</Muted> : null}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          className="min-h-11 justify-center px-2"
        >
          <Text className="text-sm text-muted">닫기</Text>
        </Pressable>
      </View>
      {/* 여행 지도는 화면의 절반만 차지한다. 제목과 닫기는 고정하고 긴 내용만 스크롤한다. */}
      <ScrollView
        ref={scrollRef}
        scrollEventThrottle={16}
        onScroll={onScrollY ? (e) => onScrollY(e.nativeEvent.contentOffset.y) : undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 4 }}
      >
        {children}
        {coord ? (
          <View className="flex-row flex-wrap gap-2">
            {buildMapLinks({ name: title, ...coord }, { appName: MAP_APP_NAME }).map((link) => (
              <Pressable
                key={link.provider}
                accessibilityRole="link"
                className="min-h-11 justify-center px-2"
                onPress={() => void openMapLink(link)}
              >
                <Text className="text-sm text-primary">{link.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Card>
  );
}
