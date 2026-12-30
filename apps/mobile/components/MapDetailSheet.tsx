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

function MapAction({
  label,
  icon: Icon,
  onPress,
  primary = false,
}: {
  label: string;
  icon: typeof Phone;
  onPress: () => void;
  primary?: boolean;
}) {
  const { ink, onAccent } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{ minHeight: 48, minWidth: 48 }}
      className={`flex-row items-center justify-center gap-1 rounded-full px-4 active:opacity-80 ${primary ? 'bg-pv-accent' : 'bg-surface-strong'}`}
    >
      <Icon size={18} color={primary ? onAccent : ink} />
      <Text className={`font-pinvi-semibold ${primary ? 'text-pv-on-accent' : 'text-ink'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function shareText(message: string) {
  void Share.share({ message }).catch(() => Alert.alert('주소를 공유하지 못했습니다.'));
}

/** 주유소는 주소를 공유하거나 복사한다. 길찾기가 없으면 공유가 첫 동작이다. */
function FuelAddressActions({ address, primary }: { address: string; primary: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      const clipboard = await import('expo-clipboard');
      if (!(await clipboard.setStringAsync(address))) throw new Error();
      setCopied(true);
    } catch {
      Alert.alert('주소를 복사하지 못했습니다.');
    }
  }
  return (
    <>
      <MapAction
        label="주소 공유"
        icon={Share2}
        onPress={() => shareText(address)}
        primary={primary}
      />
      <MapAction label={copied ? '복사됨' : '주소 복사'} icon={Copy} onPress={copy} />
    </>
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
  const href = phone ? telHref(phone) : null;
  const call = () => {
    if (href) void Linking.openURL(href).catch(() => Alert.alert('전화 앱을 열 수 없습니다.'));
  };
  return (
    <>
      <View className="flex-row flex-wrap items-center gap-2">
        {children}
        {coord ? (
          <MapAction
            label="길찾기"
            icon={Navigation}
            onPress={() => setDirections(!directions)}
            primary={fuel || !children}
          />
        ) : null}
        {!fuel && href ? <MapAction label="전화" icon={Phone} onPress={call} /> : null}
        {!fuel && address && sharePlace ? (
          <MapAction
            label="공유"
            icon={Share2}
            onPress={() => shareText(address === title ? title : [title, address].join('\n'))}
          />
        ) : null}
        {fuel && address ? <FuelAddressActions address={address} primary={!coord} /> : null}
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
