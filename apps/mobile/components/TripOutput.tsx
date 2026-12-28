import { useState, type ReactNode } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import {
  buildTripCalendar,
  buildTripExport,
  tripPrintText,
  type TripExportSource,
} from '@pinvi/domain';
import { CalendarPlus, ScrollText } from 'lucide-react-native';
import { Button, Muted, Subheading } from './ui';

export function TripOutput({
  view,
  renderTrigger,
}: {
  view: TripExportSource;
  renderTrigger?: (open: () => void) => ReactNode;
}) {
  const [model, setModel] = useState<ReturnType<typeof buildTripExport>>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!model) {
    const open = () => {
      setMessage('');
      setModel(buildTripExport(view));
    };
    return renderTrigger ? (
      renderTrigger(open)
    ) : (
      <Button label="여행 내보내기" variant="secondary" onPress={open} />
    );
  }
  const calendar = buildTripCalendar(model);
  const output = async (kind: 'calendar' | 'print') => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const device = await import('../lib/itineraryOutput');
      if (kind === 'calendar') {
        await device.saveCalendar(model.title, calendar.content);
        setMessage('일정 파일을 저장했습니다.');
      } else await device.printText(model.title, tripPrintText(model));
    } catch {
      setMessage(
        kind === 'calendar'
          ? '일정 파일을 저장하지 못했습니다. 저장 폴더를 확인하세요.'
          : '인쇄 화면을 열지 못했습니다.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (!busy) setModel(undefined);
      }}
    >
      <View
        testID="trip-export-sheet"
        accessibilityViewIsModal
        className="flex-1 justify-end bg-scrim-sheet"
      >
        <ScrollView className="grow-0 rounded-t-pv-panel bg-canvas">
          <View className="gap-3 px-5 pt-5 pb-10">
            <Subheading>내보내기</Subheading>
            <Muted>
              {model.title} · 캘린더 일정 {calendar.events}건 · 제외 {calendar.omitted}건
            </Muted>
            <Button
              icon={CalendarPlus}
              label="캘린더 저장 (.ics)"
              disabled={busy || !calendar.events}
              onPress={() => void output('calendar')}
            />
            <Button
              icon={ScrollText}
              variant="secondary"
              label="인쇄 · PDF 저장"
              disabled={busy}
              onPress={() => void output('print')}
            />
            {message ? <Muted>{message}</Muted> : null}
            <Button
              label="내보내기 닫기"
              variant="secondary"
              disabled={busy}
              onPress={() => setModel(undefined)}
            />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}
