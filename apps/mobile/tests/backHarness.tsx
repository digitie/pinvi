/**
 * 뒤로 가기 시험 틀. 화면을 실제로 쌓고, 휴대폰의 뒤로 가기를 Android와 같은 순서로 보낸다.
 *
 * 1. 열린 창(`Modal`)이 있으면 그 창의 `onRequestClose`
 * 2. 등록된 `BackHandler` — 나중에 등록한 것부터, 참을 돌려주면 멈춘다
 * 3. 앞 화면으로 돌아가기(막아 둔 화면이면 `usePreventRemove`로 알린다)
 * 4. 돌아갈 화면이 없으면 앱을 나간다
 */
import {
  createContext,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from 'react';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BackHandler, Platform } from 'react-native';
import { expect, vi } from 'vitest';
import { AlertHost } from '../components/AlertHost';

type Params = Record<string, string | undefined>;
type Route = { key: number; name: string; params: Params; path: string };
type Action = { type: string };
type Guard = (event: { data: { action: Action }; repeat: () => void }) => void;

let pages: Record<string, ComponentType> = {};
let routes: Route[] = [];
let exited = false;
let nextKey = 1;
const guards = new Map<symbol, { route: number; guard: Guard }>();
const listeners = new Set<() => void>();
type Press = Parameters<typeof BackHandler.addEventListener>[1];
const presses: Press[] = [];
const pressed = { type: 'hardwareBackPress' } as unknown as Parameters<Press>[0];
const RouteContext = createContext<Route | null>(null);

function set(next: Route[]) {
  routes = next;
  for (const listener of listeners) listener();
}
const useRoutes = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => routes,
  );

function resolve(href: string): Omit<Route, 'key'> {
  const [path = '/', query = ''] = href.split('?');
  const parts = path.split('/').filter(Boolean);
  for (const name of Object.keys(pages)) {
    const pattern = name.split('/').filter((part) => part !== 'index');
    if (pattern.length !== parts.length) continue;
    const params: Params = Object.fromEntries(new URLSearchParams(query));
    const same = pattern.every((part, i) => {
      if (!part.startsWith('[')) return part === parts[i];
      params[part.slice(1, -1)] = parts[i];
      return true;
    });
    if (same) return { name, params, path };
  }
  throw new Error('시험에 없는 화면: ' + href);
}
const enter = (href: string): Route => ({ key: nextKey++, ...resolve(href) });

/**
 * 화면을 없애는 이동. 막아 둔 화면이 있으면 옮기지 않고, 없어질 화면 모두에 한꺼번에 알린다.
 * 다시 보낸 이동은 모두 알린 뒤에 한다(expo-router와 같다).
 */
function remove(next: Route[], action: Action) {
  const kept = new Set(next.map((route) => route.key));
  const gone = new Set(routes.map((route) => route.key).filter((key) => !kept.has(key)));
  const blocking = [...guards].filter(([, item]) => gone.has(item.route));
  if (!blocking.length) {
    set(next);
    return;
  }
  const again: (() => void)[] = [];
  for (const [id, { guard }] of blocking)
    guard({
      data: { action },
      repeat: () => {
        guards.delete(id);
        again.push(() => remove(next, action));
      },
    });
  for (const run of again) run();
}

const router = {
  push: (href: string) => set([...routes, enter(href)]),
  navigate: (href: string) => router.push(href),
  replace: (href: string) => remove([...routes.slice(0, -1), enter(href)], { type: 'REPLACE' }),
  canGoBack: () => routes.length > 1,
  back: () => {
    if (routes.length > 1) remove(routes.slice(0, -1), { type: 'GO_BACK' });
  },
  dismissTo: (href: string) => {
    const target = resolve(href);
    const at = routes.map((route) => route.name).lastIndexOf(target.name);
    const found = routes[at];
    remove(
      found
        ? [...routes.slice(0, at), { ...found, ...target }]
        : [...routes.slice(0, -1), enter(href)],
      { type: 'POP_TO' },
    );
  },
  setParams: (params: Params) =>
    set(
      routes.map((route, i) =>
        i === routes.length - 1 ? { ...route, params: { ...route.params, ...params } } : route,
      ),
    ),
};

function useRoute() {
  const route = use(RouteContext);
  if (!route) throw new Error('화면 밖에서 경로를 읽었습니다.');
  return route;
}
function useIsFocused() {
  const own = useRoute();
  return useRoutes().at(-1)?.key === own.key;
}
function usePreventRemove(prevent: boolean, guard: Guard) {
  const { key } = useRoute();
  const id = useRef(Symbol('guard'));
  const latest = useRef(guard);
  useLayoutEffect(() => {
    latest.current = guard;
  });
  useLayoutEffect(() => {
    const own = id.current;
    if (!prevent) return;
    guards.set(own, { route: key, guard: (event) => latest.current(event) });
    return () => {
      guards.delete(own);
    };
  }, [prevent, key]);
  return () => {
    guards.delete(id.current);
  };
}

/** `vi.mock('expo-router', async () => (await import('./backHarness')).expoRouter)` */
export const expoRouter = {
  useRouter: () => router,
  useRoute: () => ({ key: String(useRoute().key) }),
  useNavigation: () => ({ getState: () => ({ routes, index: routes.length - 1 }) }),
  useIsFocused,
  usePreventRemove,
  useLocalSearchParams: () => useRoute().params,
  useGlobalSearchParams: () => useRoutes().at(-1)?.params ?? {},
  usePathname: () => useRoutes().at(-1)?.path ?? '/',
  useRootNavigationState: () => ({ key: 'root' }),
  useFocusEffect: useEffect,
  Stack: { Screen: () => null },
  Link: ({ children }: { children?: ReactNode }) => children,
  Redirect: () => null,
};

/** 뒤로 가기를 보지 않는 시험의 `expo-router` 대역에 함께 넣는 기본값. */
export const routerStubs = {
  useIsFocused: () => true,
  usePreventRemove: () => () => undefined,
  useRoute: () => ({ key: 'screen' }),
  useNavigation: () => ({ getState: () => undefined }),
  useRouter: () => ({ canGoBack: () => false }),
};

function Screens({ outside }: { outside?: ReactNode }) {
  return (
    <>
      {useRoutes().map((route, i, all) => {
        const Page = pages[route.name]!;
        return (
          <RouteContext key={route.key} value={route}>
            <div data-testid={'page:' + route.name} hidden={i < all.length - 1}>
              <Page />
            </div>
          </RouteContext>
        );
      })}
      {outside}
      <AlertHost />
    </>
  );
}

/** 앱을 연다. `path`는 앞에서부터 쌓인 화면의 주소다. */
export function openApp(
  screens: Record<string, ComponentType>,
  path: string[],
  { outside, client }: { outside?: ReactNode; client?: QueryClient } = {},
) {
  Platform.OS = 'android';
  presses.length = 0;
  guards.clear();
  exited = false;
  pages = screens;
  routes = path.map(enter);
  vi.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    presses.push(handler);
    return {
      remove: () => {
        const at = presses.indexOf(handler);
        if (at >= 0) presses.splice(at, 1);
      },
    };
  });
  vi.spyOn(BackHandler, 'exitApp').mockImplementation(() => {
    exited = true;
  });
  const queries =
    client ??
    new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queries}>
      <Screens outside={outside} />
    </QueryClientProvider>,
  );
}

/** 시험 끝에 되돌린다. */
export function closeApp() {
  cleanup();
  Platform.OS = 'web';
  vi.restoreAllMocks();
}

/**
 * jsdom에는 애니메이션이 없다. 열린 창이 다 떠야 react-native-web이 그 창에 뒤로 가기를 준다.
 * `AnimationEvent`가 없는 jsdom에서 React는 앞에 webkit이 붙은 이름을 듣는다.
 */
export function settleDialogs() {
  act(() => {
    for (const frame of document.querySelectorAll('[aria-modal]'))
      for (let el = frame.parentElement; el && el !== document.body; el = el.parentElement)
        for (const name of ['animationend', 'webkitAnimationEnd'])
          el.dispatchEvent(new Event(name, { bubbles: true }));
  });
}
/** 사람이 다음 동작을 하기 전의 짧은 틈. 저장 시작 같은 상태가 화면에 닿는다. */
async function breath() {
  await act(async () => new Promise<void>((done) => setTimeout(done, 5)));
  settleDialogs();
}
/** 휴대폰의 뒤로 가기 단추나 밀기. */
export async function pressBack() {
  await act(async () => {
    if (document.querySelector('[aria-modal]')) {
      fireEvent.keyUp(document, { key: 'Escape' });
      return;
    }
    for (const press of [...presses].reverse()) if (press(pressed)) return;
    if (router.canGoBack()) router.back();
    else exited = true;
  });
  await breath();
}

/** 지금 쌓인 화면의 주소. 앱을 나갔으면 비어 있다. */
export const history = () =>
  exited
    ? []
    : routes.map(({ path, params }) => (params.section ? path + '#' + params.section : path));
/** 화면 밖의 이동(알림을 누름 등). */
export const go = (run: (to: typeof router) => void) => act(async () => run(router));

const visible = (node: HTMLElement) => {
  for (let el: HTMLElement | null = node; el; el = el.parentElement)
    if (el.hidden || el.style.display === 'none') return false;
  return true;
};
/** 창이 열려 있으면 맨 위 창만 만질 수 있다. */
const front = () =>
  within([...document.querySelectorAll<HTMLElement>('[aria-modal]')].at(-1) ?? document.body);
/** 보이는 것 가운데 이름이나 글자가 맞는 마지막 것. */
const find = (name: string | RegExp) =>
  [...front().queryAllByText(name), ...front().queryAllByLabelText(name)].filter(visible).at(-1);

/** 이름이나 글자로 찾아 누른다. */
export async function tap(name: string | RegExp) {
  const target = await waitFor(() => {
    const node = find(name);
    if (!node) throw new Error('누를 것이 없습니다: ' + name);
    return node;
  });
  await act(async () => {
    fireEvent.click(target);
  });
  await breath();
}
export async function type(label: string, value: string) {
  const field = await waitFor(() => {
    const node = front().queryAllByLabelText(label).filter(visible).at(-1);
    if (!node) throw new Error('입력칸이 없습니다: ' + label);
    return node;
  });
  await act(async () => {
    fireEvent.change(field, { target: { value } });
  });
}
/** 지금 화면(감추지 않은 것)에 보이는가. */
export const shown = (text: string | RegExp) => !!find(text);
export const DISCARD = '작성한 내용을 버릴까요?';
/** 묻는지, 계속 쓰면 남는지, 버리면 떠나는지 함께 본다. */
export async function expectAsks(label: string, value: string) {
  expect(shown(DISCARD)).toBe(true);
  await tap('계속 쓰기');
  expect(shown(DISCARD)).toBe(false);
  expect((front().getAllByLabelText(label).at(-1) as HTMLInputElement).value).toBe(value);
  await pressBack();
  await tap('버리기');
}
