import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  type ScrollViewInstance,
  View,
} from 'react-native';
import { detailLines, type MobilityDetail } from '@pinvi/hooks/mobility';
import { searches, useSearch, stamp, type Search } from '../lib/mobility';
import { TransportCard } from './TransportCard';
import { Button, Field, Body, Muted, Subheading } from './ui';

function useMapBack(back: () => void) {
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android') return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => subscription.remove();
    }, [back]),
  );
}

export function MobilityCard({
  item,
  onClose,
  onBack,
}: {
  item: MobilityDetail;
  onClose: () => void;
  onBack?: () => void;
}) {
  return (
    <TransportCard title={item.name} category={item.category} coord={item.coord} onClose={onClose}>
      {onBack ? <Button label="목록으로" variant="secondary" onPress={onBack} /> : null}
      {item.address ? <Body>{item.address}</Body> : null}
      <Muted>수집 {item.collected} · 수집 당시 기준</Muted>
      {detailLines(item.facts).map(({ text: line, key }) => (
        <Body key={key}>{line}</Body>
      ))}
    </TransportCard>
  );
}

export function ShelterDetail({ item, onClose }: { item: MobilityDetail; onClose: () => void }) {
  useMapBack(onClose);
  return <MobilityCard item={item} onClose={onClose} />;
}

export function SearchResults({ onClose }: { onClose: () => void }) {
  const {
    draft,
    edit,
    dataset,
    change,
    page,
    search,
    notice,
    offset,
    move,
    reload,
    results,
    selected,
    selectResult,
  } = useSearch();
  const list = useRef<ScrollViewInstance>(null);
  const returnTo = useRef<string | null>(null);
  const back = () => selectResult(null);
  useMapBack(selected ? back : onClose);
  if (selected) return <MobilityCard item={selected} onClose={onClose} onBack={back} />;
  return (
    <TransportCard
      scrollRef={list}
      key={dataset + offset}
      title="전국 주차·충전 검색"
      onClose={onClose}
    >
      <View className="my-2 flex-row flex-wrap gap-1">
        {(Object.keys(searches) as Search[]).map((id) => (
          <Button
            key={id}
            label={searches[id]}
            selected={dataset === id}
            variant={dataset === id ? 'primary' : 'secondary'}
            onPress={() => change(id)}
          />
        ))}
      </View>
      <View className="mb-3 flex-row items-end gap-2">
        <View className="flex-1">
          <Field
            label="이름 또는 주소"
            maxLength={100}
            value={draft}
            onChangeText={edit}
            onSubmitEditing={search}
          />
        </View>
        <Button label="검색" onPress={search} />
      </View>
      {notice ? (
        <View accessibilityLiveRegion="polite">
          <Body>{notice}</Body>
        </View>
      ) : null}
      {page === undefined ? (
        <Muted>불러오는 중…</Muted>
      ) : page === null ? (
        <Button label="정보를 불러오지 못했습니다. 다시 시도" onPress={reload} />
      ) : (
        <>
          <Muted>
            수집 {stamp(page.collected_at)} · {offset / 20 + 1}쪽
          </Muted>
          {!results.length ? <Body>검색 결과가 없습니다.</Body> : null}
          {results.map((row) => (
            <Pressable
              key={row.id}
              accessibilityRole="button"
              className="min-h-11 gap-1 border-b border-hairline py-3"
              onPress={() => {
                Keyboard.dismiss();
                returnTo.current = row.id;
                selectResult(row.id);
              }}
              onLayout={({ nativeEvent }) => {
                if (returnTo.current !== row.id) return;
                list.current?.scrollTo({ y: nativeEvent.layout.y, animated: false });
                returnTo.current = null;
              }}
            >
              <Subheading>{row.name}</Subheading>
              {row.address ? <Muted>{row.address}</Muted> : null}
              {row.facts[0] ? <Body>{row.facts[0]}</Body> : null}
            </Pressable>
          ))}
          <View className="flex-row justify-between">
            {offset > 0 ? <Button label="이전" onPress={() => move(offset - 20)} /> : null}
            {page.has_more ? <Button label="다음" onPress={() => move(offset + 20)} /> : null}
          </View>
        </>
      )}
    </TransportCard>
  );
}
