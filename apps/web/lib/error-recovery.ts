import { createErrorRecovery } from '@kor-travel/ui/error-recovery';

export {
  PAGE_UNLOAD_RESET_MS,
  errorRecoveryMessage,
  installPageUnloadTracking,
  isLikelyRecoverableNextRuntimeError,
  isPageUnloading,
  shouldAutoReloadForError,
} from '@kor-travel/ui/error-recovery';

export const errorRecovery = createErrorRecovery({ storagePrefix: 'pinvi.web.error-reload' });
export const { errorReloadStorageKey, claimErrorReloadAttempt, clearErrorReloadAttempt } = errorRecovery;
