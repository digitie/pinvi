import { appNavigation, isAppTabActive } from '@pinvi/domain';
import { colors } from '@pinvi/design-tokens';
import { useRouter } from 'expo-router';
import { CalendarDays, LayoutDashboard, Map, Newspaper, Paperclip } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { usePalette } from '../lib/theme';

const icons = { CalendarDays, LayoutDashboard, Map, Newspaper, Paperclip };

export function Wordmark() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityLabel="Pinvi 홈"
      accessibilityRole="button"
      onPress={() => router.navigate('/')}
      className="min-h-[48px] flex-row items-center gap-2 active:opacity-60"
    >
      <Svg
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="none"
        stroke={colors.primary}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <Path d="M12 21.5s-6.5-6.2-6.5-11.3a6.5 6.5 0 0 1 13 0c0 5.1-6.5 11.3-6.5 11.3Z M8.6 9.4 12 13.2l3.4-3.8" />
      </Svg>
      <Text className="font-pinvi-bold text-lg font-bold text-ink">Pinvi</Text>
    </Pressable>
  );
}

export function BottomNavigation({ path }: { path: string }) {
  const router = useRouter();
  const palette = usePalette();
  const current = path === '/' ? '/home' : path;
  if (
    !appNavigation.some((tab) => isAppTabActive(current, tab.href)) &&
    !/^\/(settings|profile)(\/|$)/.test(path)
  )
    return null;
  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={{ backgroundColor: palette.canvas }}>
      <View className="flex-row bg-surface-soft" accessibilityRole="tablist">
        {appNavigation.map(({ href, label, icon }) => {
          const selected = isAppTabActive(current, href);
          const Icon = icons[icon];
          return (
            <Pressable
              key={href}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              aria-selected={selected}
              android_ripple={{ color: palette.dark ? '#ffffff20' : '#00000010' }}
              onPress={() => router.navigate(href === '/home' ? '/' : href)}
              className="min-h-[76px] flex-1 items-center justify-center gap-1 pt-1.5 pb-2"
            >
              <View
                className={`h-8 w-14 items-center justify-center rounded-full ${selected ? 'bg-primary-tint' : ''}`}
              >
                <Icon
                  size={23}
                  color={selected ? palette.ink : palette.dark ? '#c4c4ca' : colors.muted}
                  strokeWidth={selected ? 2.35 : 1.75}
                />
              </View>
              <Text
                numberOfLines={1}
                className={
                  selected
                    ? 'text-xs font-pinvi-bold font-bold text-ink'
                    : 'text-xs font-pinvi-medium text-muted'
                }
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
