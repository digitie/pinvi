import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Award, ChevronDown, Clock, ExternalLink, TriangleAlert, Trees } from 'lucide-react-native';
import {
  containingAreaLabel,
  recommendationGroups,
  safeExternalUrl,
  videoTimestamp,
} from '@pinvi/domain';
import type { FeatureDetailCard } from '@pinvi/schemas';
import type { FeatureSourceInfo } from '../lib/featureIntroduction';
import { usePalette } from '../lib/theme';
import { Body, Muted } from './ui';

export function FactLink({ url, label }: { url?: string | null; label: string }) {
  const href = safeExternalUrl(url);
  const { ink } = usePalette();
  if (!href) return <Muted>{label}</Muted>;
  return (
    <Pressable
      accessibilityRole="link"
      className="flex-row items-center gap-2 py-1"
      style={{ minHeight: 48, minWidth: 48 }}
      onPress={() => void Linking.openURL(href).catch(() => Alert.alert('링크를 열 수 없습니다.'))}
    >
      <ExternalLink size={16} color={ink} />
      <Text className="shrink text-sm text-body underline">{label}</Text>
    </Pressable>
  );
}

function Collection({ name, rounds }: ReturnType<typeof recommendationGroups>[number]) {
  const [open, setOpen] = useState(false);
  const { ink } = usePalette();
  if (rounds.length === 1)
    return (
      <View className="flex-row gap-2 items-center">
        <Award color={ink} size={17} />
        <Text className="flex-1 text-ink font-pinvi-semibold">{rounds[0]?.title}</Text>
      </View>
    );
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="flex-row items-center gap-2"
        style={{ minHeight: 48, minWidth: 48 }}
        onPress={() => setOpen(!open)}
      >
        <Award size={18} color={ink} />
        <Text className="flex-1 text-ink">
          {name} · {rounds.length}회 선정
        </Text>
        <ChevronDown
          size={18}
          color={ink}
          style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
        />
      </Pressable>
      {open ? <Muted>{rounds.map((r) => r.round).join(' · ')}</Muted> : null}
    </View>
  );
}

export function MapEvidence({ card }: { card: FeatureDetailCard }) {
  const [more, setMore] = useState(false);
  const videos = card.kind === 'place' ? (card.videos ?? []) : [];
  const groups = recommendationGroups(card.official_collections ?? []);
  return (
    <>
      {groups.map((group) => (
        <Collection key={group.name} {...group} />
      ))}
      {groups.length > 0
        ? card.collection_sources?.map((s) => (
            <FactLink key={s.name} label={'출처 · ' + s.name} url={s.url} />
          ))
        : null}
      {card.kind === 'place' && card.heritage_record ? (
        <Body>
          국가유산 등록 자료 · 소장 유물일 수도 있어요. 방문 전에 관람할 수 있는지 확인해 주세요.
        </Body>
      ) : null}
      {videos.slice(0, more ? videos.length : 1).map((video) => (
        <View key={video.video_id}>
          {(video.starts.length ? video.starts : [null]).map((start, index) => (
            <FactLink
              key={start ?? 'start'}
              label={[
                index ? '이어지는 장면' : video.title || 'YouTube 영상 보기',
                !index && video.channel,
                start != null && videoTimestamp(start) + '부터',
              ]
                .filter(Boolean)
                .join(' · ')}
              url={
                'https://www.youtube.com/watch?v=' +
                encodeURIComponent(video.video_id) +
                (start != null ? '&t=' + start + 's' : '')
              }
            />
          ))}
        </View>
      ))}
      {videos.length > 1 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: more }}
          onPress={() => setMore(!more)}
          className="min-h-[48px] justify-center"
        >
          <Body>{more ? '접기' : '영상 ' + (videos.length - 1) + '편 더 보기'}</Body>
        </Pressable>
      ) : null}
    </>
  );
}

function OpeningHours({ info }: { info: FeatureSourceInfo }) {
  const { ink } = usePalette();
  const [open, setOpen] = useState(false);
  const hours = info.hours;
  const headline = hours?.headline || info.place?.business_hours;
  return (
    <>
      {headline && hours ? (
        <View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="영업 정보"
            accessibilityState={{ expanded: open }}
            className="flex-row items-center gap-2 min-h-[48px] rounded-pv-map-control bg-surface-soft px-3 py-2 active:bg-surface-strong"
            onPress={() => setOpen(!open)}
          >
            <Clock size={17} color={ink} />
            <Text className="flex-1 text-body">{headline}</Text>
            <ChevronDown
              size={18}
              color={ink}
              style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
            />
          </Pressable>
          {open ? (
            <View className="pl-6 gap-2">
              {hours.week.map((row) => (
                <Text
                  key={row.day}
                  className={row.today ? 'font-pinvi-bold text-ink' : 'text-body'}
                >
                  {row.day}　{row.text}
                </Text>
              ))}
              {hours.groups.map((g) => (
                <Body key={g.label}>
                  {g.label}　{g.lines.join(' · ')}
                </Body>
              ))}
              <Muted>
                {hours.source} · {hours.asOf}
              </Muted>
            </View>
          ) : null}
        </View>
      ) : headline ? (
        <Body>{headline}</Body>
      ) : null}
    </>
  );
}

export function MapPlaceFacts({ info }: { info: FeatureSourceInfo }) {
  const { ink } = usePalette();
  const { detail: card } = info;
  if (!card) return null;
  const period =
    card.kind === 'notice' || card.kind === 'event'
      ? [card.start_date, card.end_date].filter(Boolean).join(' ~ ')
      : null;

  return (
    <>
      {card.containing_areas?.map((area) => {
        const hazard = area.area_kind === 'hazard_zone';
        const Icon = hazard ? TriangleAlert : Trees;
        return (
          <View
            key={area.area_kind + area.name}
            className="flex-row items-center gap-2 rounded-sm bg-surface-soft px-2 py-1 self-start"
          >
            <Icon size={16} color={ink} />
            <Text
              className={hazard ? 'text-sm text-error-text shrink' : 'text-sm text-body shrink'}
            >
              {containingAreaLabel(area)}
            </Text>
          </View>
        );
      })}
      {period ? (
        <View className="flex-row items-center gap-2">
          <Clock size={16} color={ink} />
          <Body>{period}</Body>
        </View>
      ) : null}
      {card.kind === 'event' && card.venue && card.venue.trim() !== card.address_line?.trim() ? (
        <Body>{card.venue}</Body>
      ) : null}
      {card.kind === 'notice' && card.body ? <Body>{card.body}</Body> : null}
      <OpeningHours info={info} />
      {card.kind === 'price'
        ? card.items.map((item, idx) => (
            <View
              key={item.name + idx}
              className="flex-row justify-between gap-2 border-b border-hairline py-2"
            >
              <Text className="flex-1 text-ink">{item.name}</Text>
              <Body>
                {item.price ?? '-'} {card.unit}
              </Body>
            </View>
          ))
        : null}
    </>
  );
}
