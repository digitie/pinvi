import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { BackHandler, Platform } from 'react-native';
import { useIsFocused, usePreventRemove, useRoute, useRouter } from 'expo-router';
import { Alert } from './alert';
import { useOpened } from './opened';

type Go = () => void;
/** 뒤로 가기를 받는 차례. 큰 것부터, 같으면 나중에 연 것부터 닫는다. */
const RANK = {
  /** 페이지에 쓴 입력. 펼친 것을 모두 닫은 뒤 화면을 떠날 때에만 묻는다. */
  page: 0,
  /** 화면 안에 펼친 것과 지도의 이전 위치. */
  open: 1,
  /** 지도 위의 카드. 지도를 나중에 옮겼어도 카드부터 닫는다. */
  card: 2,
};
type Layer = {
  /** 어느 화면의 것인가. */
  screen: string;
  /** 이 화면이 지금 보이는가. 다른 화면에 덮인 동안에는 뒤로 가기를 받지 않는다. */
  focused: boolean;
  rank: number;
  released: boolean;
  /** `go`는 막아 둔 화면 이동이다. 앱을 나가려던 때에는 없다. */
  back: (go?: Go) => void;
  release: () => void;
};
/** 연 순서대로 쌓인다. 뒤로 가기는 보이는 화면에서 마지막에 연 것 하나만 닫는다. */
const layers: Layer[] = [];
const backActions = new Set(['POP', 'GO_BACK', 'POP_TO', 'POP_TO_TOP']);
/** 이미 다시 보낸 이동. 한 이동이 여러 화면을 없애면 화면마다 알려 오지만 한 번만 보낸다. */
const repeated = new WeakSet<object>();

function topLayer() {
  const visible = layers.filter((layer) => layer.focused && !layer.released);
  const top = Math.max(...visible.map((layer) => layer.rank));
  return visible.filter((layer) => layer.rank === top).at(-1);
}

/** 화면 안의 뒤로 단추. 휴대폰의 뒤로 가기와 같이 열린 것부터 닫고, 없으면 `leave`로 나간다. */
export function goBack(leave: Go) {
  const top = topLayer();
  if (top) top.back(leave);
  else leave();
}

/** 이 화면의 X. 화면 안에 펼친 것이 있어도 그것만 닫지 않고 화면을 나간다. 입력을 받지 않는 화면에서만 쓴다. */
export function leaveScreen(leave: Go) {
  for (const layer of [...layers]) if (layer.focused) layer.release();
  leave();
}

/** 뒤로 가기(단추, 밀기, 머리글의 화살표)를 받는다. `Modal`은 스스로 받으므로 쓰지 않는다. */
function useLayer(active: boolean, rank: number, onBack: (go?: Go) => void) {
  const focused = useIsFocused();
  const { key: screen } = useRoute();
  const [released, setReleased] = useState(false);
  const [wasFocused, setWasFocused] = useState(focused);
  if (released && !active) setReleased(false);
  if (wasFocused !== focused) {
    setWasFocused(focused);
    // 떠났던 화면이 다시 보이면 열려 있던 것부터 닫는다.
    if (focused) setReleased(false);
  }
  const guard = active && !released;
  const layer = useRef<Layer>({
    screen,
    focused,
    rank,
    released: false,
    back: onBack,
    release: () => undefined,
  });
  const disable = usePreventRemove(
    guard && (focused || rank === RANK.page) && Platform.OS !== 'web',
    ({ data, repeat }) => {
      const own = layer.current;
      if (own.released || (own.focused && topLayer() !== own)) return;
      if (backActions.has(data.action.type)) {
        own.back(repeat);
        return;
      }
      // 로그아웃처럼 화면을 바꾸는 이동은 막지 않는다. 아래에 남는 화면의 것은 그대로 둔다.
      for (const item of [...layers]) if (item.screen === own.screen) item.release();
      if (repeated.has(data.action)) return;
      repeated.add(data.action);
      repeat();
    },
  );
  useEffect(() => {
    layer.current.focused = focused;
    layer.current.back = onBack;
    layer.current.release = () => {
      layer.current.released = true;
      setReleased(true);
      disable();
    };
  });
  useEffect(() => {
    if (!guard) return;
    const own = layer.current;
    own.released = false;
    layers.push(own);
    return () => {
      layers.splice(layers.indexOf(own), 1);
    };
  }, [guard]);
  useEffect(() => {
    if (!guard || Platform.OS !== 'android') return;
    const own = layer.current;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (topLayer() !== own) return false;
      own.back();
      return true;
    });
    return () => subscription.remove();
  }, [guard]);
}

/** 감춰 둔 탭 안에서는 거짓이다. 보이지 않는 것이 뒤로 가기를 먼저 받지 않게 한다. */
export const BackVisible = createContext(true);

/** 화면 안에 펼친 것(검색칸, 도구, 확인 줄, 단계)이 있는 동안 뒤로 가기로 그것만 닫는다. */
export function useBack(active: boolean, onBack: () => void) {
  const visible = use(BackVisible);
  useLayer(active && visible, RANK.open, onBack);
}

/** 지도 위에 연 카드. 그 사이 지도를 옮겼어도 뒤로 가기는 카드부터 닫는다. */
export function useCardBack(active: boolean, onBack: () => void) {
  const visible = use(BackVisible);
  useOpened(active);
  useLayer(active && visible, RANK.card, onBack);
}

type Ask = (onDiscard: () => void, onKeep: () => void) => void;
type Draft = {
  /** 처음과 달라진 입력이 있는가. */
  dirty: boolean;
  /** 저장·전송 중인가. 끝날 때까지 닫지 않는다. */
  busy?: boolean;
  /** 묻는 말. 정하지 않으면 작성한 내용을 버릴지 묻는다. */
  ask?: Ask;
};

function question(title: string, keep: string, discard: string): Ask {
  return (onDiscard, onKeep) =>
    Alert.alert(
      title,
      undefined,
      [
        { text: keep, style: 'cancel', onPress: onKeep },
        { text: discard, style: 'destructive', onPress: onDiscard },
      ],
      { onDismiss: onKeep },
    );
}
const askDiscard = question('작성한 내용을 버릴까요?', '계속 쓰기', '버리기');
/** 한 번만 보이는 링크와 토큰. */
export const askLeaveLink = question('링크를 복사하지 않고 닫을까요?', '계속 보기', '닫기');
export const askLeaveToken = question('토큰을 복사하지 않고 닫을까요?', '계속 보기', '닫기');
export const askStopUpload = question('파일 올리기를 중단할까요?', '계속 올리기', '중단');

/** 창 안쪽 화면이 가진 입력. 창의 주인은 `() => draftRef.current`로 닫는 순간의 값을 본다. */
export type DraftRef = RefObject<{ dirty: boolean; busy: boolean }>;
export function useDraftReport(draftRef: DraftRef | undefined, dirty: boolean, busy: boolean) {
  useLayoutEffect(() => {
    if (!draftRef) return;
    draftRef.current = { dirty, busy };
    return () => {
      draftRef.current = { dirty: false, busy: false };
    };
  }, [draftRef, dirty, busy]);
}

/** 창 안의 입력. 닫는 모든 방법(뒤로, X, 바깥, 취소)을 돌려준 함수로 감싼다. */
export function useDiscard(draft: Draft | (() => Draft)) {
  const asking = useRef(false);
  return function guard(close: () => void) {
    const { dirty, busy = false, ask = askDiscard } = typeof draft === 'function' ? draft() : draft;
    if (busy || asking.current) return;
    if (!dirty) {
      close();
      return;
    }
    asking.current = true;
    ask(
      () => {
        asking.current = false;
        close();
      },
      () => {
        asking.current = false;
      },
    );
  };
}

/**
 * 페이지에 쓴 입력. 뒤로 가기와 머리글의 화살표를 막고 묻는다.
 * 돌려주는 `leave`는 저장을 마친 뒤처럼 묻지 않고 나갈 때 쓴다. 그 사이 다른 화면으로 갔으면 옮기지 않는다.
 */
export function useDiscardPage(draft: Draft) {
  const router = useRouter();
  const focused = useIsFocused();
  const visible = useRef(focused);
  useEffect(() => {
    visible.current = focused;
    return () => {
      visible.current = false;
    };
  }, [focused]);
  const guard = useDiscard(draft);
  const { dirty, busy = false } = draft;
  useLayer(dirty || busy, RANK.page, (go) =>
    guard(() => {
      releasePages();
      if (go) go();
      else if (router.canGoBack()) router.back();
      else BackHandler.exitApp();
    }),
  );
  return useCallback((go: Go) => {
    if (!visible.current) return;
    releasePages();
    go();
  }, []);
}

/** 한 화면의 입력이 여럿이어도 한 번만 묻는다. */
function releasePages() {
  for (const layer of [...layers]) if (layer.focused && layer.rank === RANK.page) layer.release();
}
