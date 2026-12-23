import {
  amenityPlace,
  amenitySummary,
  referenceDateLabel,
  shownAmenities,
} from '@/lib/stationAmenities';
import type { RailStationAmenity } from '@pinvi/schemas';
import {
  Accessibility,
  ArrowUpDown,
  Baby,
  Bike,
  ChevronDown,
  CircleParking,
  FileText,
  HandHelping,
  Info,
  Landmark,
  Lock,
  MapPin,
  MoveHorizontal,
  PackageSearch,
  Smartphone,
  Toilet,
  type LucideIcon,
} from 'lucide-react';
import { useId, useState } from 'react';

const ICONS: Partial<Record<string, LucideIcon>> = {
  elevator: ArrowUpDown,
  escalator: ArrowUpDown,
  wheelchair_lift: Accessibility,
  moving_walk: MoveHorizontal,
  toilet: Toilet,
  nursing_room: Baby,
  wheelchair_charger: Accessibility,
  phone_charger: Smartphone,
  customer_center: Info,
  mobility_helper: HandHelping,
  lost_and_found: PackageSearch,
  locker: Lock,
  civil_kiosk: FileText,
  atm: Landmark,
  bicycle_rack: Bike,
  transfer_parking: CircleParking,
};

const ROW = 'flex min-h-13 w-full items-center gap-3 py-1.5 text-left text-sm text-ink';

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronDown
      className={`size-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`}
      aria-hidden="true"
    />
  );
}

/** 시설 한 종류. 누르면 곳마다의 위치를 펼친다. */
function Amenity({ amenity, testId }: { amenity: RailStationAmenity; testId: string }) {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const Icon = ICONS[amenity.code] ?? MapPin;
  const label = (
    <>
      <Icon className="size-5 shrink-0 text-body" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block">{amenity.name}</span>
        <span className="block text-xs text-muted">{amenitySummary(amenity)}</span>
      </span>
    </>
  );
  return (
    <li data-testid={`${testId}-item`} data-code={amenity.code} data-status={amenity.status}>
      {amenity.items.length === 0 ? (
        <div className={ROW}>{label}</div>
      ) : (
        <button
          type="button"
          className={`focus-ring rounded-sm ${ROW}`}
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen(!open)}
        >
          {label}
          <Chevron open={open} />
        </button>
      )}
      {open && (
        <ul id={regionId} aria-label={`${amenity.name} 위치`} className="pb-2 pl-8 text-sm">
          {amenity.items.map((item, index) => {
            const { title, detail } = amenityPlace(item);
            return (
              // 같은 설명의 시설이 여럿일 수 있어 자리로 구분한다. 순서는 바뀌지 않는다.
              <li key={index} className="border-t border-hairline py-2 [overflow-wrap:anywhere]">
                <p className="text-ink">{title}</p>
                {detail && <p className="text-xs text-muted">{detail}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

/** 역의 편의시설. 이 역의 자료가 하나도 없거나 아직 주지 않는 서버면 그리지 않는다. */
export function StationAmenities({
  amenities,
  testId,
}: {
  amenities: readonly RailStationAmenity[] | undefined;
  testId: string;
}) {
  const [all, setAll] = useState(false);
  const headingId = useId();
  const shown = shownAmenities(amenities ?? []);
  if (!shown) return null;
  const rows = all ? [...shown.common, ...shown.rest] : shown.common;
  return (
    <section
      aria-labelledby={headingId}
      className="border-t border-hairline pt-3"
      data-testid={testId}
    >
      <h3 id={headingId} className="pb-1 text-base font-semibold text-ink">
        편의시설
      </h3>
      <ul className="divide-y divide-hairline border-y border-hairline">
        {rows.map((amenity) => (
          <Amenity key={amenity.code} amenity={amenity} testId={testId} />
        ))}
      </ul>
      {shown.rest.length > 0 && (
        <button
          type="button"
          className="focus-ring flex min-h-11 items-center gap-1 rounded-sm text-sm font-semibold text-ink"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          data-testid={`${testId}-toggle`}
        >
          {all ? '자주 찾는 시설만 보기' : `나머지 시설 ${shown.rest.length}가지 보기`}
          <Chevron open={all} />
        </button>
      )}
      <p className="text-xs text-muted">
        KRIC 공개 자료
        {shown.referenceDate && ` · 기준일 ${referenceDateLabel(shown.referenceDate)}`}
        {rows.some((amenity) => amenity.items.length === 0) && (
          <span className="block">&quot;자료 없음&quot;은 시설이 없다는 뜻이 아닙니다.</span>
        )}
      </p>
    </section>
  );
}
