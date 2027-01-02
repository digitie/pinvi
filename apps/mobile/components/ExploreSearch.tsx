import { type ComponentRef, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Alert } from '../lib/alert';
import { useQuery } from '@tanstack/react-query';
import { geoApi } from '@pinvi/api-client';
import { useDebounce, useMapSearchHistory } from '@pinvi/hooks';
import {
  friendlyErrorText,
  MAP_SEARCH_DELAY_MS,
  MAP_SEARCH_MIN_CHARS,
  MAP_SEARCH_MAX_CHARS,
  mapSearchEmpty,
  mapSearchParams,
  mapSearchSources,
  OPERATION_UNCONFIRMED_LABEL,
  routeSummaryLine,
  safeExternalUrl,
  searchResultCategory,
  withOccurrenceKeys,
} from '@pinvi/domain';
import type { PlaceSearchResult } from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useReducedMotion } from 'react-native-reanimated';
import { ArrowLeft, ArrowUpRight, History, Search, MapPin, X } from 'lucide-react-native';
import { usePalette } from '../lib/theme';
import { ScreenArea } from './ScreenArea';
import { Body, Button, ErrorView, Loading, Muted, Subheading } from './ui';
import { useOpened } from '../lib/opened';

const historyStorage = async () =>
  (await import('@react-native-async-storage/async-storage')).default;

export function ExploreSearch({
  bbox,
  initialTerm = '',
  choose,
  close,
}: {
  bbox: string | null;
  /** 결과를 보고 돌아왔을 때 다시 보여 줄 검색어. */
  initialTerm?: string;
  choose: (result: PlaceSearchResult, term: string) => void;
  close: () => void;
}) {
  useOpened();
  const { user } = useAuth();
  const history = useMapSearchHistory(
    user?.user_id ?? null,
    historyStorage,
    MAP_SEARCH_MIN_CHARS,
    MAP_SEARCH_MAX_CHARS,
  );
  function submit(value: string) {
    setInput(value);
    setSubmitted(value);
    history.save(value);
  }
  const reduced = useReducedMotion();
  const [input, setInput] = useState(initialTerm);
  function update(value: string) {
    setInput(value);
    setSubmitted('');
  }
  const term = input.trim();
  const [submitted, setSubmitted] = useState(initialTerm);
  return (
    <Modal onRequestClose={close} animationType={reduced ? 'none' : 'slide'}>
      <ScreenArea style={{ paddingHorizontal: 12, paddingTop: 12 }}>
        <SearchField
          autoFocus={!initialTerm}
          input={input}
          update={update}
          close={close}
          submit={() => submit(term)}
        />
        <ScrollView
          className="flex-1 px-2 pt-4"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 32 }}
        >
          {!term ? (
            <SearchSuggestions history={history} submit={submit} />
          ) : term.length < MAP_SEARCH_MIN_CHARS ? (
            <Muted>두 글자 이상 입력해 주세요.</Muted>
          ) : (
            <SearchResults
              userId={user?.user_id}
              bbox={bbox}
              term={term}
              submitted={submitted}
              choose={(result) => {
                history.save(term);
                choose(result, term);
              }}
            />
          )}
        </ScrollView>
      </ScreenArea>
    </Modal>
  );
}

/** 종류, 이름, 주소, 길의 길이. 장소의 분류는 이름 위에 적는다. */
function ResultText({ row }: { row: PlaceSearchResult }) {
  const kind = row.source === 'feature' ? row.category_label : null;
  const description = row.road_address ?? row.address ?? (kind ? null : searchResultCategory(row));
  const route = row.kind === 'route' ? routeSummaryLine(row.route) : null;
  return (
    <>
      <Muted>{kind || mapSearchSources[row.source]}</Muted>
      <Subheading>{row.name}</Subheading>
      {description ? <Body>{description}</Body> : null}
      {route ? <Muted>{route}</Muted> : null}
    </>
  );
}

/** 카카오와 네이버에서 찾은 장소를 그 지도에서 연다. */
function ProviderLink({ row }: { row: PlaceSearchResult }) {
  const link =
    row.source === 'kakao' || row.source === 'naver' ? safeExternalUrl(row.provider_url) : null;
  return link ? (
    <Button
      variant="secondary"
      label={mapSearchSources[row.source] + '에서 보기'}
      onPress={() => void Linking.openURL(link).catch(() => Alert.alert('링크를 열 수 없습니다.'))}
    />
  ) : null;
}

function Result({
  row,
  choose,
}: {
  row: PlaceSearchResult;
  choose: (row: PlaceSearchResult) => void;
}) {
  const disabled = !row.coord && !row.feature_id;
  return (
    <View className="mb-1 rounded-pv-control bg-surface-soft px-4 py-2">
      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={() => choose(row)}
        className="min-h-[48px] justify-center gap-1 py-2"
      >
        <ResultText row={row} />
        {row.operation_unconfirmed ? <Muted>{OPERATION_UNCONFIRMED_LABEL}</Muted> : null}
        {!row.coord ? (
          <Muted>{disabled ? '위치 정보 없음' : '위치 정보 없음 · 상세 보기'}</Muted>
        ) : null}
      </Pressable>
      <ProviderLink row={row} />
    </View>
  );
}

function SearchSuggestions({
  history,
  submit,
}: {
  history: ReturnType<typeof useMapSearchHistory>;
  submit: (value: string) => void;
}) {
  const { ink } = usePalette();
  const [examples, setExamples] = useState(false);
  return (
    <>
      {history.terms.length > 0 && (
        <View className="mb-4">
          <View className="flex-row items-center justify-between">
            <Subheading>최근 검색어</Subheading>
            <Pressable
              accessibilityRole="button"
              onPress={history.clear}
              className="min-h-[48px] justify-center"
            >
              <Muted>전체 삭제</Muted>
            </Pressable>
          </View>
          <View className="gap-0.5 overflow-hidden rounded-pv-group">
            {history.terms.map((item) => (
              <View key={item} className="flex-row items-center bg-surface-soft pl-3">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item + ' 다시 검색'}
                  onPress={() => submit(item)}
                  className="min-h-[60px] flex-1 flex-row gap-3 items-center"
                >
                  <View className="size-9 rounded-full bg-pv-selected items-center justify-center">
                    <History color={ink} size={20} />
                  </View>
                  <View className="flex-1">
                    <Body>{item}</Body>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item + ' 삭제'}
                  onPress={() => history.remove(item)}
                  className="size-[48px] items-center justify-center"
                >
                  <X size={18} color={ink} />
                </Pressable>
              </View>
            ))}
          </View>
        </View>
      )}
      {history.terms.length ? (
        <>
          <Muted>주소나 장소를 두 글자 이상 입력해 주세요.</Muted>
          <Button
            variant="ghost"
            label={examples ? '검색 예시 접기' : '검색 예시 보기'}
            onPress={() => setExamples(!examples)}
          />
        </>
      ) : (
        <Subheading>검색 예시</Subheading>
      )}
      {(!history.terms.length || examples) && (
        <>
          {(
            [
              ['장소명', '강구항'],
              ['지역명', '영덕군 강구면'],
              ['도로명 주소', '영덕군 군청길 116'],
            ] as const
          ).map(([kind, name]) => (
            <Pressable
              key={kind}
              accessibilityRole="button"
              accessibilityLabel={name + ' 검색'}
              onPress={() => {
                submit(name);
              }}
              style={{ minHeight: 64 }}
              className="flex-row items-center gap-3"
            >
              <MapPin size={21} color={ink} />
              <View className="flex-1">
                <Subheading>{name}</Subheading>
                <Muted>{kind}</Muted>
              </View>
              <ArrowUpRight size={18} color={ink} />
            </Pressable>
          ))}
        </>
      )}
    </>
  );
}

function SearchField({
  autoFocus,
  input,
  update,
  close,
  submit,
}: {
  autoFocus: boolean;
  input: string;
  update: (value: string) => void;
  close: () => void;
  submit: () => void;
}) {
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const { accent, ink, muted } = usePalette();
  return (
    <View
      style={{ minHeight: 56 }}
      className="flex-row items-center rounded-full bg-surface-strong px-1"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="닫기"
        onPress={close}
        style={{ width: 48, height: 48 }}
        className="items-center justify-center"
      >
        <ArrowLeft size={24} color={ink} />
      </Pressable>
      <TextInput
        ref={field}
        accessibilityLabel="장소·주소 검색"
        maxLength={MAP_SEARCH_MAX_CHARS}
        autoFocus={autoFocus}
        underlineColorAndroid="transparent"
        cursorColor={accent}
        value={input}
        placeholder="장소명 또는 주소 검색"
        placeholderTextColor={muted}
        style={{ flex: 1, minHeight: 48, fontSize: 17, color: ink, paddingHorizontal: 4 }}
        autoCapitalize="none"
        returnKeyType="search"
        onChangeText={update}
        onSubmitEditing={submit}
      />
      {!input.length && (
        <View className="size-[48px] items-center justify-center">
          <Search size={21} color={ink} />
        </View>
      )}
      {input.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="검색어 지우기"
          style={{ width: 48, height: 48 }}
          className="items-center justify-center"
          onPress={() => {
            update('');
            field.current?.focus();
          }}
        >
          <X color={ink} size={22} />
        </Pressable>
      )}
    </View>
  );
}

function SearchResults({
  term,
  submitted,
  userId,
  bbox,
  choose,
}: {
  term: string;
  submitted: string;
  userId?: string;
  bbox: string | null;
  choose: (r: PlaceSearchResult) => void;
}) {
  const delayed = useDebounce(term, MAP_SEARCH_DELAY_MS);

  const ready = term.length >= MAP_SEARCH_MIN_CHARS && (term === delayed || term === submitted);
  const results = useQuery({
    queryKey: ['map-search', userId, bbox, ready ? term : null],
    queryFn: ({ signal }) =>
      geoApi(apiClient).searchPlaces(mapSearchParams(term, bbox), { signal }),
    enabled: ready,
    retry: false,
    gcTime: 0,
  });
  return !ready || results.isPending ? (
    <Loading />
  ) : results.isError ? (
    <ErrorView message={friendlyErrorText(results.error)} onRetry={() => void results.refetch()} />
  ) : !results.data.results.length ? (
    <Muted>{mapSearchEmpty(results.data)}</Muted>
  ) : (
    <>
      <Subheading>검색 결과</Subheading>
      {withOccurrenceKeys(results.data.results, (row) =>
        JSON.stringify([
          row.source,
          row.feature_id ?? row.poi_id ?? row.external_id ?? [row.name, row.coord],
        ]),
      ).map(({ item: row, key }) => (
        <Result key={key} row={row} choose={choose} />
      ))}
    </>
  );
}
