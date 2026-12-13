import type { OpsOverviewData, OpsFailureList } from '@kor-travel/ui/ops';
import { z } from 'zod';

const list = <T>(key: keyof T) =>
  z.custom<T>(
    (value) => value != null && typeof value === 'object' && Array.isArray(Reflect.get(value, key)),
  );
export const overviewSchema = list<OpsOverviewData>('provided');
export const runHref = (runId: string) => `/admin/etl/runs/${encodeURIComponent(runId)}`;
export const failureSchema = list<OpsFailureList>('items');
export { list as opsList };
