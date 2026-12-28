// Metro resolves devicePush.android.ts on Android.
type Native = typeof import('./devicePush.android');
export const disconnect: Native['disconnect'] = async () => {};
export const syncDevice: Native['syncDevice'] = async () => ({
  enabled: false,
  preview: false,
  message: 'Android에서 설정할 수 있어요.',
});
export const subscribe: Native['subscribe'] = () => () => {};

export const requestInitialPermission: Native['requestInitialPermission'] = async () => {};
