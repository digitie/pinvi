import { Linking, Pressable, View } from 'react-native';
import { facility, placeFacts, useParking, type Place } from '../lib/mobility';
import { Body, Muted, Subheading } from './ui';

export function PlaceSources({ card }: { card: Place }) {
  const parking = useParking(card);
  const label = facility(card);
  const source = card.enckc;
  return (
    <>
      {label ? <Subheading>{label}</Subheading> : null}
      {placeFacts(card, parking).map((line) => (
        <Body key={line}>{line}</Body>
      ))}
      {source?.headword.trim() ? (
        <View className="gap-1 border-l-2 border-hairline pl-3">
          <Subheading>
            {source.headword}
            {source.field && ' · ' + source.field}
          </Subheading>
          {source.description ? <Body>{source.description}</Body> : null}
          {source.keywords.length > 0 ? (
            <Muted>{[...new Set(source.keywords)].join(' · ')}</Muted>
          ) : null}
          {source.media_title ? <Muted>관련 자료 · {source.media_title}</Muted> : null}
          <Pressable
            accessibilityRole="link"
            className="min-h-[48px] justify-center"
            onPress={() => void Linking.openURL(source.url).catch(() => {})}
          >
            <Body className="underline">한국민족문화대백과사전 원문</Body>
          </Pressable>
        </View>
      ) : null}
    </>
  );
}
