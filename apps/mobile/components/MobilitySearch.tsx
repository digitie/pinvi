import { useState } from 'react';
import { Modal, FlatList, View, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { searches, useSearch, resultRows, stamp, type Search } from '../lib/mobility';
import { ChipButton } from './ChipStrip';
import { Button, Field, Body, Muted, Subheading } from './ui';
export function MobilitySearch() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ChipButton
        accessibilityRole="button"
        className="min-h-11 justify-center rounded-full border border-hairline bg-canvas px-4"
        onPress={() => setOpen(true)}
      >
        <Text className="text-sm text-body">주차·충전 검색</Text>
      </ChipButton>
      {open ? (
        <Modal visible onRequestClose={() => setOpen(false)}>
          <SafeAreaView className="flex-1 bg-canvas px-4">
            <View className="flex-row items-center justify-between">
              <Subheading>전국 주차·충전 검색</Subheading>
              <Button label="닫기" variant="secondary" onPress={() => setOpen(false)} />
            </View>
            <SearchResults />
          </SafeAreaView>
        </Modal>
      ) : null}
    </>
  );
}
export function SearchResults() {
  const { draft, edit, dataset, change, page, search, notice, offset, move, reload } = useSearch();
  return (
    <>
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
        <Text accessibilityLiveRegion="polite" className="text-body">
          {notice}
        </Text>
      ) : null}
      {page === undefined ? (
        <Muted>불러오는 중…</Muted>
      ) : page === null ? (
        <Button label="정보를 불러오지 못했습니다. 다시 시도" onPress={reload} />
      ) : (
        <FlatList
          key={dataset + offset}
          data={resultRows(page)}
          keyExtractor={(row) => row.id}
          ListHeaderComponent={
            <Muted>
              수집 {stamp(page.collected_at)} · {offset / 20 + 1}쪽
            </Muted>
          }
          ListEmptyComponent={<Body>검색 결과가 없습니다.</Body>}
          renderItem={renderResult}
          ListFooterComponent={
            <View className="flex-row justify-between">
              {offset > 0 ? <Button label="이전" onPress={() => move(offset - 20)} /> : null}
              {page.has_more ? <Button label="다음" onPress={() => move(offset + 20)} /> : null}
            </View>
          }
        />
      )}
    </>
  );
}

function renderResult({ item: row }: { item: ReturnType<typeof resultRows>[number] }) {
  return (
    <View className="gap-1 border-b border-hairline py-3">
      <Subheading>{row.name}</Subheading>
      {row.address ? <Muted>{row.address}</Muted> : null}
      {[...new Set(row.facts)].map((line) => (
        <Body key={line}>{line}</Body>
      ))}
    </View>
  );
}
