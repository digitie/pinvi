import { File } from 'expo-file-system';
import { storageApi } from '@pinvi/api-client';
import {
  ATTACHMENT_UPLOAD_CONTENT_TYPES,
  allowedUploadMessage,
  buildAttachmentCreate,
  contentTypeFromFile,
  isAllowedUploadFile,
  safeExternalUrl,
} from '@pinvi/domain';
import type { TripAttachmentCreate } from '@pinvi/schemas';
import { api, apiClient } from './api';
import { mobileConfig } from './config';

export type AttachmentScope = { tripId: string; dayIndex?: number; poiId?: string };

export function attachmentActions({ tripId, dayIndex, poiId }: AttachmentScope) {
  const trips = api.trips;
  if (poiId !== undefined)
    return {
      purpose: 'poi_attachment' as const,
      list: () => trips.listPoiAttachments(tripId, poiId),
      create: (body: TripAttachmentCreate) => trips.createPoiAttachment(tripId, poiId, body),
      download: (id: string) => trips.poiAttachmentDownloadUrl(tripId, poiId, id),
      remove: (id: string) => trips.deletePoiAttachment(tripId, poiId, id),
    };
  if (dayIndex !== undefined)
    return {
      purpose: 'trip_day_attachment' as const,
      list: () => trips.listDayAttachments(tripId, dayIndex),
      create: (body: TripAttachmentCreate) => trips.createDayAttachment(tripId, dayIndex, body),
      download: (id: string) => trips.dayAttachmentDownloadUrl(tripId, dayIndex, id),
      remove: (id: string) => trips.deleteDayAttachment(tripId, dayIndex, id),
    };
  return {
    purpose: 'trip_attachment' as const,
    list: () => trips.listAttachments(tripId),
    create: (body: TripAttachmentCreate) => trips.createAttachment(tripId, body),
    download: (id: string) => trips.attachmentDownloadUrl(tripId, id),
    remove: (id: string) => trips.deleteAttachment(tripId, id),
  };
}

// 임시 주소는 앱의 로그인 토큰 없이 API 프록시에서만 사용한다.
export function attachmentUrl(raw: string, expires: string, operation: 'uploads' | 'downloads') {
  const href = safeExternalUrl(raw);
  if (!href || !(Date.parse(expires) > Date.now())) return null;
  try {
    const url = new URL(href);
    if (url.origin !== new URL(mobileConfig.apiBaseUrl).origin) return null;
    if (url.protocol !== 'https:' && mobileConfig.buildProfile !== 'local') return null;
    if (url.search || url.hash || !url.pathname.startsWith('/storage/' + operation + '/'))
      return null;
    return /^\/storage\/(uploads|downloads)\/[\w-]+\.[\w-]+$/.test(url.pathname) ? href : null;
  } catch {
    return null;
  }
}

export class AttachmentError extends Error {}

export async function uploadAttachment(
  actions: ReturnType<typeof attachmentActions>,
  signal: AbortSignal,
) {
  const { result: file } = await File.pickFileAsync({
    mimeTypes: [...ATTACHMENT_UPLOAD_CONTENT_TYPES],
  });
  if (!file || signal.aborted) return false;
  if (!/^(file|content):\/\//.test(file.uri))
    throw new AttachmentError('기기에서 파일을 읽을 수 없습니다.');
  const metadata = { name: file.name, type: file.type, size: file.size };
  if (!metadata.size) throw new AttachmentError('빈 파일은 업로드할 수 없습니다.');
  if (!isAllowedUploadFile(metadata)) throw new AttachmentError(allowedUploadMessage());
  const up = await storageApi(apiClient).createUploadUrl({
    filename: metadata.name,
    content_type: contentTypeFromFile(metadata),
    content_length: metadata.size,
    purpose: actions.purpose,
  });
  if (signal.aborted) return false;
  const url = attachmentUrl(up.upload_url, up.expires_at, 'uploads');
  if (!url) throw new AttachmentError('업로드 주소가 유효하지 않습니다. 다시 시도해 주세요.');
  if (metadata.size > up.max_upload_bytes)
    throw new AttachmentError('업로드 가능한 파일 크기를 초과했습니다.');
  const response = await file.upload(url, { httpMethod: 'PUT', headers: up.headers, signal });
  if (signal.aborted) return false;
  if (response.status < 200 || response.status >= 300)
    throw new AttachmentError('파일 전송에 실패했습니다. 다시 시도해 주세요.');
  await actions.create(buildAttachmentCreate(up, metadata));
  return true;
}
