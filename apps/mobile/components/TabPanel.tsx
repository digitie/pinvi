import type { ReactNode } from 'react';
import { View } from 'react-native';
import { BackVisible } from '../lib/useBack';

/** 다른 탭으로 가도 적던 글과 올리던 파일을 지키며 감추기만 한다. */
export function TabPanel({
  visible,
  className,
  children,
}: {
  visible: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <BackVisible.Provider value={visible}>
      <View style={{ display: visible ? 'flex' : 'none' }} className={className}>
        {children}
      </View>
    </BackVisible.Provider>
  );
}
