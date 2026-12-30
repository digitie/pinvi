import { Search as SearchIcon } from 'lucide-react-native';
import { useCallback, useRef, useLayoutEffect, type ComponentRef } from 'react';
import { useFocusEffect, useIsFocused, usePreventRemove } from 'expo-router';
import {
  AccessibilityInfo,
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
import { Button, Field, type FieldHandle, Body, Muted, Subheading } from './ui';

function useMapBack(back: () => void) {
  const focused = useIsFocused();
  usePreventRemove(focused && Platform.OS !== 'web', ({ data, repeat }) => {
    // 헤더와 가장자리 뒤로 가기만 소비한다. 로그아웃 등의 경로 교체는 통과시킨다.
    if (data.action.type === 'POP' || data.action.type === 'GO_BACK') back();
    else repeat();
  });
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
    <TransportCard
      title={item.name}
      category={item.category}
      coord={item.coord}
      address={item.address}
      onClose={onClose}
    >
      {onBack ? <Button label="목록으로" variant="secondary" onPress={onBack} /> : null}
      <Muted>수집 {item.collected} · 수집 당시 기준</Muted>
      {detailLines(item.facts).map(({ text: line, key }) => (
        <View key={key} className="rounded-md bg-surface-soft px-4 py-3">
          <Body>{line}</Body>
        </View>
      ))}
    </TransportCard>
  );
}

export function ShelterDetail({ item, onClose }: { item: MobilityDetail; onClose: () => void }) {
  useMapBack(onClose);
  return <MobilityCard item={item} onClose={onClose} />;
}

function useListReturn(selected: MobilityDetail | undefined) {
  const list = useRef<ScrollViewInstance>(null);
  const field = useRef<FieldHandle>(null);
  const buttons = useRef(new Map<string, ComponentRef<typeof Pressable>>());
  const scroll = useRef(0);
  const previous = useRef<{ id: string; y: number } | null>(null);
  useLayoutEffect(() => {
    if (selected || !previous.current) return;
    const saved = previous.current;
    const frame = requestAnimationFrame(() => {
      const row = buttons.current.get(saved.id);
      list.current?.scrollTo({ y: row ? saved.y : 0, animated: false });
      const target = row ?? field.current;
      if (target) {
        if (Platform.OS === 'web') target.focus();
        else AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
      }
      previous.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);
  return {
    list,
    field,
    onScrollY: (y: number) => {
      scroll.current = y;
    },
    remember: (id: string) => {
      previous.current = { id, y: scroll.current };
    },
    register: (id: string, node: ComponentRef<typeof Pressable> | null) => {
      if (node) buttons.current.set(id, node);
      else buttons.current.delete(id);
    },
  };
}

function SearchCategories({
  dataset,
  change,
}: Pick<ReturnType<typeof useSearch>, 'dataset' | 'change'>) {
  return (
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
  );
}

function SearchRows({
  results,
  selectResult,
  restore,
}: Pick<ReturnType<typeof useSearch>, 'results' | 'selectResult'> & {
  restore: ReturnType<typeof useListReturn>;
}) {
  return (
    <>
      {' '}
      {results.map((row) => (
        <Pressable
          key={row.id}
          accessibilityRole="button"
          className="min-h-[56px] gap-1 rounded-lg bg-surface-soft p-4 active:bg-surface-strong"
          onPress={() => {
            Keyboard.dismiss();
            restore.remember(row.id);
            selectResult(row.id);
          }}
          ref={(node) => restore.register(row.id, node)}
        >
          <Subheading>{row.name}</Subheading>
          {row.address ? <Muted>{row.address}</Muted> : null}
          {row.facts[0] ? <Body>{row.facts[0]}</Body> : null}
        </Pressable>
      ))}
    </>
  );
}

function SearchPage({
  state,
  restore,
}: {
  state: ReturnType<typeof useSearch>;
  restore: ReturnType<typeof useListReturn>;
}) {
  const { page, unpublished, reload, results, offset, move, change, selectResult } = state;
  if (page === undefined) return <Muted>불러오는 중…</Muted>;
  if (unpublished)
    return (
      <View accessibilityLiveRegion="polite">
        <Body>실시간 주차 여유 정보가 아직 제공되지 않습니다.</Body>
        <Button label="일반 주차장 검색" onPress={() => change('parking')} />
      </View>
    );
  if (page === null)
    return <Button label="정보를 불러오지 못했습니다. 다시 시도" onPress={reload} />;
  return (
    <>
      {' '}
      <Muted>
        수집 {stamp(page.collected_at)} · {offset / 20 + 1}쪽
      </Muted>
      {!results.length ? <Body>검색 결과가 없습니다.</Body> : null}
      <SearchRows results={results} selectResult={selectResult} restore={restore} />
      <View className="flex-row justify-between">
        {offset > 0 ? <Button label="이전" onPress={() => move(offset - 20)} /> : null}
        {page.has_more ? <Button label="다음" onPress={() => move(offset + 20)} /> : null}
      </View>
    </>
  );
}

export function SearchResults({ onClose }: { onClose: () => void }) {
  const state = useSearch();
  const { draft, edit, dataset, change, search, notice, offset, selected, selectResult } = state;
  const restore = useListReturn(selected);
  const back = () => selectResult(null);
  useMapBack(selected ? back : onClose);
  if (selected) return <MobilityCard item={selected} onClose={onClose} onBack={back} />;
  return (
    <TransportCard
      scrollRef={restore.list}
      onScrollY={restore.onScrollY}
      key={dataset + offset}
      title="전국 주차·충전 검색"
      onClose={onClose}
    >
      <SearchCategories dataset={dataset} change={change} />
      <View className="mb-3 flex-row items-center gap-2">
        <View className="flex-1">
          <Field
            ref={restore.field}
            label="이름 또는 주소"
            maxLength={100}
            value={draft}
            onChangeText={edit}
            returnKeyType="search"
            onSubmitEditing={search}
          />
        </View>
        <Button label="검색" icon={SearchIcon} onPress={search} />
      </View>
      {notice ? (
        <View accessibilityLiveRegion="polite">
          <Body>{notice}</Body>
        </View>
      ) : null}
      <SearchPage state={state} restore={restore} />
    </TransportCard>
  );
}
