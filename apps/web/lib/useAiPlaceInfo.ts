import { subscribePlaceAi } from '@pinvi/hooks';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { apiClient } from './api';

const str = z.string();
const optional = str.nullish();
const refs = { source_ids: z.array(str).default([]) };
const illustrated = { ...refs, id: str, photo_ids: z.array(str).default([]) };
const period = { start_date: optional, end_date: optional };
const note = z.object({ ...refs, ...period, text: str, menu_id: optional });
const notes = z.array(note).default([]);
const timestamp = z.iso.datetime({ offset: true });
const schema = z.object({
  notice: str.nullish(),
  status: z.enum(['empty', 'pending', 'ready', 'failed']),
  refreshable: z.array(str).default([]),
  refreshing: z.boolean(),
  deferred_until: timestamp.nullish(),
  can_start: z.boolean().default(false),
  needs_consent: z.boolean().default(false),
  data: z
    .object({
      category: z.enum(['restaurant', 'cafe', 'museum', 'gallery', 'general']),
      checked_at: timestamp,
      confidence: z.number().int().min(1).max(5).nullish(),
      checked_fields: z.record(str, timestamp).default({}),
      homepage: z
        .object({ ...refs, title: str, url: str, scope: str, operator: optional })
        .nullish(),
      sources: z.array(z.object({ id: str, title: str, url: str })).default([]),
      photos: z
        .array(z.object({ id: str, url: str, alt: str, kind: str, source_id: str }))
        .default([]),
      menus: z
        .array(
          z.object({
            ...illustrated,
            name: str,
            price_krw: z.number().nullable(),
            featured: z.boolean(),
          }),
        )
        .default([]),
      classification: z
        .object({
          ...refs,
          code: str.regex(/^\d{8}$/),
          label: str,
          confidence: z.number().int().min(1).max(5),
          reason: str,
          applied: z.boolean().optional(),
        })
        .nullish(),
      tips: z.array(note).max(3).default([]),
      family: notes,
      reviews: notes,
      notices: z
        .array(note.extend({ closure_scope: z.enum(['full', 'partial']).nullish() }))
        .default([]),
      reservations: z
        .array(
          z.object({
            ...refs,
            target: str,
            status: z.enum(['required', 'optional', 'unavailable', 'unknown']),
            deadline: optional,
            method: optional,
            url: optional,
            notes: optional,
          }),
        )
        .default([]),
      visit: z
        .object({
          ...refs,
          hours: optional,
          hours_exceptions: z.array(str).optional(),
          closed_days: optional,
          break_time: optional,
          last_order: optional,
          admission: optional,
          parking: optional,
          last_entry: optional,
        })
        .default({ source_ids: [] }),
      exhibitions: z
        .array(
          z.object({
            ...illustrated,
            ...period,
            title: str,
            description: str,
            permanent: z.boolean(),
            venue: optional,
            hours: optional,
            admission: optional,
            booking_url: optional,
            url: optional,
            artists: z.union([str, z.array(str)]).nullish(),
            age: optional,
            duration: optional,
          }),
        )
        .default([]),
    })
    .nullable(),
});
export type Result = z.output<typeof schema>;
export type PlaceInfo = NonNullable<Result['data']>;

export type ReportField =
  | 'homepage'
  | 'menus'
  | 'visit'
  | 'notices'
  | 'reservations'
  | 'family'
  | 'tips'
  | 'classification'
  | 'reviews'
  | 'exhibitions'
  | 'photos';
const reportSchema = z.object({ reported: z.literal(true) });
type ReportState = 'pending' | 'done' | 'failed';

// Mounted per trip/POI. A manual request supersedes any outstanding read.
export function useAiPlaceInfo(
  tripId: string,
  poiId: string,
  poiVersion: number,
  onStaleConsent?: () => void,
) {
  const [result, setResult] = useState<Result>();
  const [refreshStatus, setRefreshStatus] = useState<'idle' | 'sending' | 'error'>('idle');
  const [reports, setReports] = useState<Record<string, ReportState>>({});
  const reportPath = useRef('');
  const published = result?.data?.checked_at;
  const reportKey = (field: ReportField) => JSON.stringify([tripId, poiId, published, field]);
  const reportState = (field: ReportField) => reports[reportKey(field)];
  async function report(field: ReportField) {
    if (!published || !reportPath.current || ['pending', 'done'].includes(reportState(field) ?? ''))
      return;
    const key = reportKey(field);
    const update = (state: ReportState) => setReports((prev) => ({ ...prev, [key]: state }));
    update('pending');
    try {
      await apiClient.request(reportPath.current + '/report', {
        method: 'POST',
        schema: reportSchema,
        body: JSON.stringify({ field, checked_at: published }),
      });
      update('done');
    } catch {
      update('failed');
    }
  }
  const refresh = useRef<(consent: boolean) => void>(() => {});
  const [readError, setReadError] = useState(false);
  useEffect(() => {
    const path =
      '/trips/' + encodeURIComponent(tripId) + '/pois/' + encodeURIComponent(poiId) + '/ai-info';
    let disposed = false;

    let active: AbortController | undefined;
    let timer: number | undefined;
    let updating = false;
    let missedUpdate = false;
    let delay = 5000;
    async function load(post = false, consent = false) {
      if (updating || (active && !post)) return;
      missedUpdate = false;
      window.clearTimeout(timer);
      active?.abort();
      const controller = new AbortController();
      active = controller;
      updating = post;
      if (post) {
        setRefreshStatus('sending');
      }
      try {
        const request = (): Promise<Result> =>
          apiClient.request(
            path +
              (post ? '/refresh' : '') +
              (consent ? '?consent=true&poi_version=' + poiVersion : ''),
            {
              method: post ? 'POST' : 'GET',
              schema,
              signal: controller.signal,
            },
          );
        const next = await request();
        if (disposed) return;
        if (controller.signal.aborted) return;

        setReadError(false);
        setRefreshStatus('idle');
        reportPath.current = path;
        setResult((prev) =>
          (next.refreshing || next.status === 'pending') && !next.data && prev?.data
            ? { ...next, data: prev.data }
            : next,
        );
        delay = 5000;
        if (next.refreshing || next.status === 'pending') {
          const deferred = next.deferred_until ? Date.parse(next.deferred_until) - Date.now() : 0;
          timer = window.setTimeout(resume, Math.min(2_147_483_647, Math.max(delay, deferred)));
        }
      } catch (e) {
        if (disposed) return;
        if (controller.signal.aborted) return;
        const status = e && typeof e === 'object' && 'status' in e ? Number(e.status) : 0;
        if (post && consent && status === 409) {
          setResult(undefined);
          setReadError(true);
          reportPath.current = '';
          onStaleConsent?.();
          return;
        }
        if (post && status === 403) {
          setRefreshStatus('error');
          setResult((prev) => prev && { ...prev, can_start: false, refreshable: [] });
          return;
        }
        if ([401, 403, 404, 410].includes(status)) {
          setReadError(true);
          setResult(undefined);
          return;
        }
        if (post) setRefreshStatus('error');
        else setReadError(true);
        delay = Math.min(delay * 2, 60000);
        timer = window.setTimeout(resume, delay);
      } finally {
        if (!disposed) {
          if (!controller.signal.aborted) {
            active = undefined;
            updating = false;
            if (missedUpdate) resume();
            if (post) setRefreshStatus((current) => (current === 'sending' ? 'idle' : current));
          }
        }
      }
    }
    function resume() {
      if (!document.hidden) void load();
    }
    refresh.current = (consent) => void load(true, consent);
    void load();
    const unsubscribe = subscribePlaceAi(tripId, () => {
      // GET 또는 갱신 POST가 끝나기 전에 도착한 완료 알림도 한 번 더 읽는다.
      if (active) missedUpdate = true;
      else resume();
    });
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    return () => {
      disposed = true;
      unsubscribe();
      active?.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
    };
  }, [tripId, poiId, poiVersion, onStaleConsent]);
  return {
    result,
    sending: refreshStatus === 'sending',
    error: refreshStatus === 'error',
    report,
    reportState,
    readError,
    refresh: (consent: boolean) => refresh.current(consent),
  };
}
