import { useState, type ReactNode, type Ref } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { Copy, MapPin, Navigation, Phone, Share2, X } from 'lucide-react-native';
import { buildMapLinks, telHref } from '@pinvi/domain';
import { PlaceSheetFrame } from './PlaceSheetFrame';
import { useReducedMotion } from 'react-native-reanimated';
import { usePalette } from '../lib/theme';
import { MAP_APP_NAME } from '../lib/mapApps';
import { MapLinkButton } from './PlaceExtras';

type Props = {
  title: string;
  category?: string | null;
  onClose: () => void;
  children: ReactNode;
  accessory?: ReactNode;
  scrollRef?: Ref<ScrollViewInstance>;
  onScrollY?: (offset: number) => void;
};

export function MapDetailSheet({
  title,
  category,
  onClose,
  children,
  accessory,
  scrollRef,
  onScrollY,
}: Props) {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const ink = usePalette().ink;
  return (
    <PlaceSheetFrame
      name={title}
      summaryRatio={0.45}
      reducedMotion={reduced}
      expanded={expanded}
      onExpand={setExpanded}
      onClose={onClose}
      header={
        <View className="flex-row items-center gap-2 pb-3">
          <View className="flex-1">
            <Text
              accessibilityRole="header"
              className="font-pinvi-bold text-ink"
              numberOfLines={expanded ? undefined : 1}
              style={{ fontSize: 18, lineHeight: 24 }}
            >
              {title}
            </Text>
            {category ? <Text className="text-sm text-muted">{category}</Text> : null}
          </View>
          {accessory}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="닫기"
            onPress={onClose}
            className="flex-row gap-1 items-center justify-center rounded-sm border border-hairline px-3"
            style={{ minWidth: 44, minHeight: 44 }}
          >
            <X size={18} color={ink} />
            {width >= 350 ? <Text className="font-pinvi-semibold text-ink">닫기</Text> : null}
          </Pressable>
        </View>
      }
    >
      <ScrollView
        ref={scrollRef}
        scrollEventThrottle={16}
        onScroll={onScrollY ? (e) => onScrollY(e.nativeEvent.contentOffset.y) : undefined}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 10, paddingBottom: 16 }}
      >
        {children}
      </ScrollView>
    </PlaceSheetFrame>
  );
}

export function MapActions({
  title,
  address,
  coord,
  phone,
  fuel = false,
  hideContact = false,
  children,
}: {
  title: string;
  address?: string | null;
  phone?: string | null;
  coord?: { lat: number; lon: number } | null;
  fuel?: boolean;
  hideContact?: boolean;
  children?: ReactNode;
}) {
  const [directions, setDirections] = useState(false);
  const [copied, setCopied] = useState(false);
  const ink = usePalette().ink;
  const href = phone ? telHref(phone) : null;
  const action = (label: string, Icon: typeof Phone, press: () => void, primary = false) => (
    <Pressable
      accessibilityRole="button"
      onPress={press}
      style={{ minHeight: 44 }}
      className={
        'flex-row items-center justify-center gap-1 ' +
        (fuel
          ? primary
            ? 'rounded-full bg-primary px-3'
            : 'rounded-full bg-surface-soft px-3'
          : 'rounded-sm border border-hairline px-4')
      }
    >
      <Icon size={15} color={primary ? 'white' : ink} />
      <Text className={primary ? 'font-pinvi-semibold text-white' : 'font-pinvi-semibold text-ink'}>
        {label}
      </Text>
    </Pressable>
  );
  const call = () => {
    if (href) void Linking.openURL(href).catch(() => Alert.alert('전화 앱을 열 수 없습니다.'));
  };
  return (
    <>
      <View className="flex-row flex-wrap items-center gap-2">
        {children}
        {fuel && address ? (
          <>
            {action(
              '주소 공유',
              Share2,
              () =>
                void Share.share({ message: address }).catch(() =>
                  Alert.alert('주소를 공유하지 못했습니다.'),
                ),
              true,
            )}
            {action(copied ? '복사됨' : '주소 복사', Copy, async () => {
              try {
                const clipboard = await import('expo-clipboard');
                if (!(await clipboard.setStringAsync(address))) throw new Error();
                setCopied(true);
              } catch {
                Alert.alert('주소를 복사하지 못했습니다.');
              }
            })}
          </>
        ) : null}
        {coord ? action('길찾기', Navigation, () => setDirections(!directions)) : null}
        {!fuel && href ? action('전화', Phone, call) : null}
      </View>
      {coord && directions ? (
        <View className="flex-row gap-2">
          {buildMapLinks({ name: title, ...coord }, { appName: MAP_APP_NAME }).map((link) => (
            <MapLinkButton key={link.provider} link={link} />
          ))}
        </View>
      ) : null}
      {!fuel && !hideContact ? <MapContact title={title} address={address} phone={phone} /> : null}
    </>
  );
}

export function MapContact({
  title,
  address,
  phone,
}: {
  title: string;
  address?: string | null;
  phone?: string | null;
}) {
  const { ink } = usePalette();
  const href = phone ? telHref(phone) : null;
  const call = () => {
    if (href) void Linking.openURL(href).catch(() => Alert.alert('전화 앱을 열 수 없습니다.'));
  };
  return (
    <>
      {address && address !== title ? (
        <View className="flex-row gap-2 items-center">
          <MapPin size={16} color={ink} />
          <Text className="flex-1 text-body">{address}</Text>
        </View>
      ) : null}
      {href ? (
        <Pressable
          accessibilityRole="link"
          onPress={call}
          hitSlop={6}
          className="flex-row gap-2 items-center"
        >
          <Phone size={16} color={ink} />
          <Text className="text-body underline">{phone}</Text>
        </Pressable>
      ) : null}
    </>
  );
}
