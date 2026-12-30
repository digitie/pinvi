import { useState, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { Alert } from '../lib/alert';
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
  busyLabel?: string;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
  accessory?: ReactNode;
  scrollRef?: Ref<ScrollViewInstance>;
  onScrollY?: (offset: number) => void;
};

export function MapDetailSheet({
  title,
  category,
  busyLabel,
  onClose,
  onBack,
  children,
  accessory,
  scrollRef,
  onScrollY,
}: Props) {
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const ink = usePalette().ink;
  return (
    <PlaceSheetFrame
      name={title}
      summaryRatio={0.54}
      reducedMotion={reduced}
      expanded={expanded}
      onExpand={setExpanded}
      onClose={onClose}
      onBack={onBack}
      header={
        <View className="flex-row items-center gap-2 pb-3">
          <View className="flex-1">
            <Text
              accessibilityRole="header"
              className="font-pinvi-bold text-ink"
              numberOfLines={expanded ? 3 : 2}
              style={{ fontSize: expanded ? 24 : 20, lineHeight: expanded ? 32 : 26 }}
            >
              {title}
            </Text>
            {category ? (
              <Text numberOfLines={expanded ? 3 : 1} className="text-sm text-muted">
                {category}
              </Text>
            ) : null}
          </View>
          {busyLabel && <ActivityIndicator accessibilityLabel={busyLabel} color={ink} />}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="닫기"
            onPress={onClose}
            className="items-center justify-center rounded-full bg-surface-soft active:bg-surface-strong"
            style={{ minWidth: 48, minHeight: 48 }}
          >
            <X size={22} color={ink} />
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
        {accessory}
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
  sharePlace = false,
  children,
}: {
  title: string;
  address?: string | null;
  phone?: string | null;
  coord?: { lat: number; lon: number } | null;
  fuel?: boolean;
  hideContact?: boolean;
  sharePlace?: boolean;
  children?: ReactNode;
}) {
  const [directions, setDirections] = useState(false);
  const [copied, setCopied] = useState(false);
  const { ink, onAccent } = usePalette();
  const href = phone ? telHref(phone) : null;
  const action = (label: string, Icon: typeof Phone, press: () => void, primary = false) => (
    <Pressable
      accessibilityRole="button"
      onPress={press}
      style={{ minHeight: 48, minWidth: 48 }}
      className={
        'flex-row items-center justify-center gap-1 ' +
        (primary
          ? 'rounded-full bg-pv-accent px-4 active:opacity-80'
          : 'rounded-full bg-surface-strong px-4 active:opacity-80')
      }
    >
      <Icon size={18} color={primary ? onAccent : ink} />
      <Text
        className={
          primary ? 'font-pinvi-semibold text-pv-on-accent' : 'font-pinvi-semibold text-ink'
        }
      >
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
        {!fuel && coord
          ? action('길찾기', Navigation, () => setDirections(!directions), !children)
          : null}
        {!fuel && href ? action('전화', Phone, call) : null}
        {!fuel && address && sharePlace
          ? action(
              '공유',
              Share2,
              () =>
                void Share.share({
                  message: address === title ? title : [title, address].join('\n'),
                }).catch(() => Alert.alert('주소를 공유하지 못했습니다.')),
            )
          : null}
        {fuel && coord
          ? action('길찾기', Navigation, () => setDirections(!directions), true)
          : null}
        {fuel && address ? (
          <>
            {action(
              '주소 공유',
              Share2,
              () =>
                void Share.share({ message: address }).catch(() =>
                  Alert.alert('주소를 공유하지 못했습니다.'),
                ),
              !coord,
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
          style={{ minHeight: 48, minWidth: 48 }}
          className="flex-row gap-2 items-center"
        >
          <Phone size={16} color={ink} />
          <Text className="shrink text-body underline">{phone}</Text>
        </Pressable>
      ) : null}
    </>
  );
}
