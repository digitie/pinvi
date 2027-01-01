import { useReducedMotion } from 'react-native-reanimated';
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { featureApi } from '@pinvi/api-client';
import { buildNewPlaceRequest, friendlyErrorText, type NewPlaceForm } from '@pinvi/domain';
import type { Coord } from '@pinvi/schemas';
import { apiClient } from '../lib/api';
import { useDiscard } from '../lib/useBack';
import { ScreenArea } from './ScreenArea';
import { Button, ChipGroup, ErrorBanner, Field, Heading, Muted } from './ui';
import { useOpened } from '../lib/opened';

export function ExploreSuggestion({
  coord,
  close,
  finish = close,
}: {
  coord: Coord;
  /** 보내지 않고 닫는다. 위치 고르기에서 왔으면 그 단계로 돌아간다. */
  close: () => void;
  /** 접수된 뒤 닫는다. */
  finish?: () => void;
}) {
  useOpened();
  const reduced = useReducedMotion();
  const [form, setForm] = useState<NewPlaceForm>({
    kind: 'place',
    title: '',
    categories: '',
    note: '',
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const guard = useDiscard({
    dirty: !!(form.title || form.categories || form.note),
    busy,
  });
  const dismiss = done ? finish : () => guard(close);
  async function submit() {
    if (request.current) return;
    if (!form.title.trim()) {
      setError('이름을 입력하세요.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    try {
      await featureApi(apiClient).request(buildNewPlaceRequest(form, coord), {
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setDone(true);
    } catch (err) {
      if (!controller.signal.aborted) setError(friendlyErrorText(err));
    } finally {
      request.current = null;
      setBusy(false);
    }
  }
  return (
    <Modal onRequestClose={dismiss} animationType={reduced ? 'none' : 'slide'}>
      <ScreenArea style={{ padding: 16 }}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          <View className="gap-4">
            <View className="gap-1 rounded-lg bg-surface-soft p-4">
              <Heading>{done ? '장소 제안이 접수됐습니다.' : '이 위치 장소 제안'}</Heading>
              <Muted>
                위도 {coord.lat.toFixed(5)} · 경도 {coord.lon.toFixed(5)}
              </Muted>
            </View>
            {done ? (
              <Button label="닫기" onPress={finish} />
            ) : (
              <>
                <View pointerEvents={busy ? 'none' : 'auto'} className="gap-3">
                  <ChipGroup
                    label="종류"
                    options={[
                      { value: 'place', label: '장소' },
                      { value: 'event', label: '이벤트' },
                    ]}
                    value={form.kind}
                    onChange={(kind: NewPlaceForm['kind']) => setForm({ ...form, kind })}
                  />
                  <Field
                    editable={!busy}
                    label="이름"
                    maxLength={200}
                    value={form.title}
                    onChangeText={(title) => setForm({ ...form, title })}
                  />
                  <Field
                    editable={!busy}
                    label="카테고리(쉼표 구분, 선택)"
                    value={form.categories}
                    onChangeText={(categories) => setForm({ ...form, categories })}
                  />
                  <Field
                    editable={!busy}
                    multiline
                    label="메모(선택)"
                    maxLength={2000}
                    value={form.note}
                    onChangeText={(note) => setForm({ ...form, note })}
                  />
                </View>
                <ErrorBanner message={error} />
                <Button label="제안 등록" loading={busy} onPress={() => void submit()} />
                <Button label="취소" variant="secondary" disabled={busy} onPress={dismiss} />
              </>
            )}
          </View>
        </ScrollView>
      </ScreenArea>
    </Modal>
  );
}
