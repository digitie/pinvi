import { safeExternalUrl } from './visitGuide';

type Citation = { source_ids: string[] };
type Research = {
  sources: { id: string; url: string; title: string }[];
  photos: { source_id: string }[];
  homepage?: Citation | null;
  visit: Citation;
  menus: Citation[];
  reservations: Citation[];
  family: Citation[];
  reviews: Citation[];
  exhibitions: Citation[];
};
type Visibility = {
  notices: Citation[];
  homepage: boolean;
  visit: boolean;
  museum: boolean;
  closed: boolean;
};

// Keep the link to each field, even if the same page was cited under several IDs.
export function aiReferences(data: Research, visible: Visibility) {
  const groups = {
    notices: visible.notices,
    homepage: visible.homepage && data.homepage ? [data.homepage] : [],
    reservations: visible.closed ? [] : data.reservations,
    visit: visible.visit ? [data.visit] : [],
    menus: visible.museum ? [] : data.menus,
    exhibitions: visible.museum && !visible.closed ? data.exhibitions : [],
    family: data.family,
    reviews: data.reviews,
    photos:
      visible.museum && visible.closed
        ? []
        : data.photos.map((p) => ({ source_ids: [p.source_id] })),
  };
  type Field = keyof typeof groups;
  const fields = (Object.keys(groups) as Field[]).filter(
    (field) =>
      groups[field].length > 0 || (field === 'exhibitions' && visible.museum && !visible.closed),
  );
  const sources = new Map(data.sources.map((source) => [source.id, source]));
  const links = new Map<string, { title: string; url: string; fields: Set<Field> }>();
  for (const field of fields) {
    for (const id of groups[field].flatMap((item) => item.source_ids)) {
      const source = sources.get(id);
      const url = safeExternalUrl(source?.url);
      if (!source || !url) continue;
      const entry = links.get(url) ?? { title: source.title, url, fields: new Set<Field>() };
      entry.fields.add(field);
      links.set(url, entry);
    }
  }
  return { fields, links: Array.from(links.values()) };
}

// Only abbreviate a complete, ordered weekly schedule. Keep exceptions and free text intact.
export function compactAiHours(hours?: string | null) {
  if (!hours) return hours;
  const parts = hours.split(' · ');
  const days = '월화수목금토일';
  if (
    parts.length !== 7 ||
    !parts.every((part, i) => part.startsWith(days.charAt(i) + '요일: ') && part.length > 5)
  )
    return hours;
  const ranges: { start: number; end: number; text: string }[] = [];
  parts.forEach((part, i) => {
    const text = part.slice(5);
    const last = ranges.at(-1);
    if (last && last.text === text) last.end = i;
    else ranges.push({ start: i, end: i, text });
  });
  if (ranges.length === 1) return ranges[0]?.text;
  return ranges
    .map(
      ({ start, end, text }) =>
        (start === end ? days.charAt(start) : days.charAt(start) + '~' + days.charAt(end)) +
        ' ' +
        text,
    )
    .join(' · ');
}
