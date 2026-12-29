// 소켓에는 장소 정보가 없다. 해당 여행을 보고 있는 상세 화면만 권한을 확인해 다시 읽는다.
const listeners = new Map<string, Set<() => void>>();

export function subscribePlaceAi(tripId: string, listener: () => void) {
  const subscribers = listeners.get(tripId) ?? new Set<() => void>();
  listeners.set(tripId, subscribers);
  subscribers.add(listener);
  return () => {
    if (subscribers.delete(listener) && !subscribers.size) listeners.delete(tripId);
  };
}

export function notifyPlaceAiChanged(tripId: string) {
  listeners.get(tripId)?.forEach((listener) => listener());
}
