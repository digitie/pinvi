import { useState, type ReactNode } from 'react';
import { ScrollView } from 'react-native';
import {
  buildTripCalendar,
  buildTripExport,
  tripPrintText,
  type TripExportSource,
} from '@pinvi/domain';
import { CalendarPlus, ScrollText } from 'lucide-react-native';
import { BottomSheet } from './BottomSheet';
import { Button, Muted } from './ui';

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
    <BottomSheet
      title="내보내기"
      testID="trip-export-sheet"
      closeDisabled={busy}
      onClose={() => {
        if (!busy) setModel(undefined);
      }}
    >
      <ScrollView className="shrink grow-0" contentContainerClassName="gap-3">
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
      </ScrollView>
    </BottomSheet>
  );
}
