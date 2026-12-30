export interface SnackbarMessage {
  text: string;
  action?: { label: string; onPress: () => void };
}
type Listener = (message: SnackbarMessage) => void;
let listener: Listener | null = null;

export function listenSnackbar(next: Listener) {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}

/** 결과를 화면 아래에 잠깐 알린다. 고르거나 확인해야 하는 내용은 `Alert`를 쓴다. */
export function showSnackbar(message: SnackbarMessage) {
  listener?.(message);
}
