import { Wordmark } from './AppNavigation';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { LEGAL_DOC_LINKS } from '@pinvi/domain';
import { ScreenArea } from './ScreenArea';
import { PolicyLink } from './PolicyLink';
import { Muted } from './ui';

export function PublicScreen({
  children,
  plain,
  hasHeader,
  compact,
}: {
  children: ReactNode;
  plain?: boolean;
  hasHeader?: boolean;
  compact?: boolean;
}) {
  return (
    <ScreenArea edges={hasHeader ? ['bottom'] : ['top', 'bottom']}>
      <ScrollView contentContainerClassName="flex-grow" keyboardShouldPersistTaps="handled">
        {!hasHeader && (
          <View className="h-14 flex-row items-center gap-3 border-b border-hairline bg-canvas px-6">
            <Wordmark />
          </View>
        )}
        <View className={plain ? 'grow bg-canvas' : 'grow bg-map-sea dark:bg-surface-soft'}>
          <View className={`w-full max-w-lg self-center px-6 pb-10 ${compact ? 'pt-6' : 'pt-10'}`}>
            {children}
          </View>
        </View>
        <View className="gap-2 border-t border-hairline bg-canvas px-6 py-5">
          <Muted>© {new Date().getFullYear()} Pinvi · 한국 여행 계획·기록·공유</Muted>
          <View className="flex-row flex-wrap gap-x-4">
            {LEGAL_DOC_LINKS.map((item) => (
              <PolicyLink key={item.slug} {...item} inline={item.label} />
            ))}
          </View>
        </View>
      </ScrollView>
    </ScreenArea>
  );
}
