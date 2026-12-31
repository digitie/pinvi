'use client';

import { inputClassName } from '@/components/forms/input-styles';
import { PendingIcon } from '@/components/PendingIcon';
import { UnsavedInput } from '@/components/ui/useDiscardGuard';
import { buttonClassName } from '@/components/ui/button-styles';
import type { TelegramTarget, TelegramTargetCreate } from '@pinvi/schemas';
import { Info, Link2, Plus, Star, Users } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { canReceive, targetName, tripTargetLimit } from './tripTelegramTarget';

function address(target: TelegramTarget) {
  const thread = target.telegram_message_thread_id;
  return [
    targetName(target),
    target.title_snapshot,
    target.telegram_chat_id,
    thread && `주제 ${thread}`,
  ]
    .filter((value, index, values) => value && values.indexOf(value) === index)
    .join(' · ');
}

function NewChat({
  connecting,
  onConnect,
}: {
  connecting: boolean;
  onConnect: (body: TelegramTargetCreate) => void;
}) {
  const [chatId, setChatId] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatId.trim() || connecting) return;
    const data = new FormData(event.currentTarget);
    onConnect({
      telegram_chat_id: chatId.trim(),
      telegram_label: String(data.get('label') ?? '').trim() || null,
      is_default: data.has('default'),
    });
  }
  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border border-hairline p-5">
      <UnsavedInput unsaved={!!chatId.trim()} busy={connecting} onDiscard={() => setChatId('')} />
      <div className="space-y-2">
        <h3 className="text-base font-bold">새 대화방 연결</h3>
        <p className="text-sm text-muted">대화방에 Pinvi 봇을 추가한 뒤 채팅 ID를 입력하세요.</p>
      </div>
      <label className="block text-sm font-semibold">
        채팅 ID
        <input
          required
          maxLength={64}
          value={chatId}
          onChange={(event) => setChatId(event.target.value)}
          className={inputClassName({ className: 'mt-2 font-normal' })}
          placeholder="예시 -1001234567890"
        />
      </label>
      <label className="block text-sm font-semibold">
        대화방 이름 <span className="font-normal text-muted">선택</span>
        <input
          name="label"
          maxLength={80}
          className={inputClassName({ className: 'mt-2 font-normal' })}
          placeholder="예시 가족 여행방"
        />
      </label>
      <label className="flex min-h-12 items-center gap-2 text-sm">
        <input type="checkbox" name="default" />
        계정 기본 수신 대상으로 지정
      </label>
      <button
        type="submit"
        disabled={!chatId.trim() || connecting}
        className="focus-ring flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-sm font-bold text-canvas disabled:opacity-50"
      >
        <PendingIcon pending={connecting} icon={Link2} className="size-4" />
        {connecting ? '연결 중…' : '연결 확인'}
      </button>
      <p className="text-xs text-muted">확인한 대화방을 계정에 등록하고 이 여행에 연결합니다.</p>
    </form>
  );
}

export function TripTelegramRecipients({
  all,
  linked,
  selected,
  adding,
  connecting,
  onSelect,
  onAdd,
  onConnect,
  onUnlink,
}: {
  all: TelegramTarget[];
  linked: TelegramTarget[];
  selected: string;
  adding: boolean;
  onAdd: (adding: boolean) => void;
  connecting: boolean;
  onSelect: (id: string) => void;
  onConnect: (target: string | TelegramTargetCreate) => void;
  onUnlink: (id: string) => void;
}) {
  const atLimit = linked.length >= tripTargetLimit;
  const available = all.filter((target) => !linked.some((item) => item.id === target.id));
  const showForm = !atLimit && (!all.length || adding);
  return (
    <div className="space-y-2">
      {all.length === 0 ? (
        <p className="text-sm text-muted">
          등록된 Telegram 대상이 없습니다. 이 여행의 일정을 받을 대화방을 먼저 연결해 주세요.
        </p>
      ) : (
        <h3 className="flex items-center justify-between text-sm font-bold">
          받는 대화방
          <span className="text-xs font-normal text-muted">
            {atLimit ? '최대 3개 연결됨' : `${linked.length} / ${tripTargetLimit}`}
          </span>
        </h3>
      )}
      {linked.length > 0 && <LinkedChats linked={linked} onUnlink={onUnlink} />}
      <p className="flex items-start gap-1.5 text-xs leading-relaxed text-muted">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        연결은 이 여행의 자동 알림에도 적용됩니다. 그룹의 모든 멤버가 일정과 메모를 볼 수 있어요.
      </p>
      {all.length > 0 && (available.length > 0 || atLimit) && (
        <ChatSelector
          available={available}
          selected={selected}
          disabled={atLimit || adding}
          onSelect={onSelect}
          onConnect={onConnect}
        />
      )}
      {all.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted">
          {!atLimit && (
            <button
              type="button"
              className="focus-ring inline-flex min-h-12 items-center gap-1 font-semibold text-ink"
              aria-expanded={adding}
              onClick={() => {
                onSelect('');
                onAdd(!adding);
              }}
            >
              {!adding && <Plus aria-hidden="true" className="size-4" />}
              {adding ? '연결 취소' : '새 대화방 연결'}
            </button>
          )}
          <Link
            href="/settings/telegram"
            className="focus-ring inline-flex min-h-12 items-center underline"
          >
            설정 &gt; Telegram 알림
          </Link>
        </div>
      )}
      {showForm && <NewChat connecting={connecting} onConnect={onConnect} />}
    </div>
  );
}

function LinkedChats({
  linked,
  onUnlink,
}: {
  linked: TelegramTarget[];
  onUnlink: (id: string) => void;
}) {
  return (
    <ul
      className="divide-y divide-hairline rounded-xl border border-hairline px-3"
      data-testid="trip-telegram-list"
    >
      {linked.map((target) => (
        <li key={target.id} className="flex items-center gap-2 text-sm">
          <Users aria-hidden="true" className="size-4 shrink-0" />
          {target.is_default && (
            <Star className="size-3.5 shrink-0 text-primary" aria-label="기본" />
          )}
          <span className="min-w-0 flex-1 py-2 wrap-anywhere">
            {address(target)}
            {!canReceive(target) && (
              <strong className="block text-xs text-error-text">
                {target.is_enabled ? '미검증' : '비활성'} · 발송 제외
              </strong>
            )}
          </span>
          <button
            type="button"
            className="focus-ring min-h-12 shrink-0 px-1 text-xs font-semibold text-muted"
            aria-label={`${targetName(target)} 연결 해제`}
            onClick={() => onUnlink(target.id)}
            data-testid={`trip-telegram-unlink-${target.telegram_chat_id}`}
          >
            해제
          </button>
        </li>
      ))}
    </ul>
  );
}

function ChatSelector({
  available,
  selected,
  disabled,
  onSelect,
  onConnect,
}: {
  available: TelegramTarget[];
  selected: string;
  disabled: boolean;
  onSelect: (id: string) => void;
  onConnect: (id: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="받는 대화방 추가"
        value={selected}
        disabled={disabled}
        className="focus-ring min-h-12 min-w-0 flex-1 rounded-xl border border-hairline bg-canvas px-3 text-sm"
        onChange={(event) => onSelect(event.target.value)}
        data-testid="trip-telegram-select"
      >
        <option value="">연결할 대화방을 선택하세요</option>
        {available.map((target) => (
          <option key={target.id} value={target.id} disabled={!canReceive(target)}>
            {address(target)}
            {!canReceive(target) && ' (연결 불가)'}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={buttonClassName({ variant: 'secondary', size: 'sm' })}
        disabled={disabled || !selected}
        onClick={() => onConnect(selected)}
        data-testid="trip-telegram-link"
      >
        연결
      </button>
    </div>
  );
}
