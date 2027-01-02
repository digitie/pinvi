import { facility, placeFacts, useParking, type Place } from '../lib/mobility';
import { Body, Subheading } from './ui';

export function PlaceSources({ card }: { card: Place }) {
  const parking = useParking(card);
  const label = facility(card);
  return (
    <>
      {label ? <Subheading>{label}</Subheading> : null}
      {placeFacts(card, parking).map((line) => (
        <Body key={line}>{line}</Body>
      ))}
    </>
  );
}
