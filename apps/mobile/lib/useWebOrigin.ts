import { useEffect, useState } from 'react';

/** PinVi 웹 주소. 아직 모르거나 정하지 못했으면 빈 글자다. */
export function useWebOrigin() {
  const [origin, setOrigin] = useState('');
  useEffect(() => {
    let active = true;
    void import('./accountWeb')
      .then(({ accountWebOrigin }) => {
        if (active) setOrigin(accountWebOrigin());
      })
      .catch(() => {
        /* Screens work without the web address. */
      });
    return () => {
      active = false;
    };
  }, []);
  return origin;
}
