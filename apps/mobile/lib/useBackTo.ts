import { useNavigation, useRouter } from 'expo-router';

type Route = { name: string; params?: object };

/** 바로 앞이 가려던 화면이면 그리로 돌아가고, 아니면 `open`으로 연다. 같은 화면을 두 번 쌓지 않는다. */
export function useBackTo() {
  const router = useRouter();
  const navigation = useNavigation();
  return (isTarget: (route: Route) => boolean, open: () => void) => {
    const state = navigation.getState();
    const previous = state?.routes[state.index - 1];
    if (previous && isTarget(previous)) router.back();
    else open();
  };
}
