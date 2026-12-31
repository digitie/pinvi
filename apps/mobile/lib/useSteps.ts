import { useState } from 'react';

/** 창 하나 안의 단계. `back`은 바로 앞 단계로 돌아가고, 첫 단계에서는 없다. */
export function useSteps<T>(first: T) {
  const [steps, setSteps] = useState<T[]>([first]);
  return {
    step: steps[steps.length - 1] as T,
    go: (next: T) => setSteps((previous) => [...previous, next]),
    back: steps.length > 1 ? () => setSteps((previous) => previous.slice(0, -1)) : null,
  };
}
