'use client';

import { ErrorText } from '@kor-travel/ui/request-id-note';
import { publicErrorText } from '@/lib/errorText';
import { SettingsList, SettingsSection } from '@/components/app/SettingsSurface';
import { FormField } from '@/components/forms/FormField';
import { FormSelect } from '@/components/forms/FormSelect';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { leaveUnsaved } from '@/components/ui/useDiscardGuard';
import { UncopiedGuard } from '@/components/ui/UnsavedInput';
import { buttonClassName } from '@/components/ui/button-styles';
import { apiClient } from '@/lib/api';
import { pendingProps } from '@kor-travel/ui/pending';
import { copyText } from '@kor-travel/ui/share-text';
import { userApi } from '@pinvi/api-client';
import type { McpToken } from '@pinvi/schemas';
import {
  IssuedMcpToken,
  MCP_EXPIRY_OPTIONS as EXPIRY_OPTIONS,
  mcpExpiresAt,
  McpTokenDetails,
  mcpListEntry,
} from '@kor-travel/ui/settings';
import { KeyRound, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';

export default function McpTokensSettingsPage() {
  const [tokens, setTokens] = useState<McpToken[] | null>(null);
  const [name, setName] = useState('Claude Desktop');
  const [expiry, setExpiry] = useState<(typeof EXPIRY_OPTIONS)[number]['value']>('30');
  const [issued, setIssued] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<McpToken | null>(null);
  const [revoking, setRevoking] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      setTokens(await userApi(apiClient).listMcpTokens());
      setLoadError(null);
    } catch (err) {
      setLoadError(publicErrorText(err, '토큰 목록을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const run = async () => {
      await load();
    };
    void run();
  }, [load]);

  const onIssue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      setIssued(null);
      const body = { name, expires_at: mcpExpiresAt(expiry) };
      const created = await userApi(apiClient).issueMcpToken(body);
      setIssued(created.token);
      // 목록을 아직 받지 못했으면 새 토큰만으로 전부인 것처럼 보이지 않게 다시 읽는다.
      if (tokens == null) await load();
      else setTokens((prev) => [mcpListEntry(created), ...(prev ?? [])]);
    } catch (err) {
      setError(publicErrorText(err, '발급 실패'));
    } finally {
      setSaving(false);
    }
  };

  const onRevoke = async () => {
    if (!pendingRevoke) return;
    setRevoking(true);
    setError(null);
    try {
      await userApi(apiClient).revokeMcpToken(pendingRevoke.token_id);
      setIssued(null);
      await load();
    } catch (err) {
      setError(publicErrorText(err, '회수 실패'));
    } finally {
      setRevoking(false);
      setPendingRevoke(null);
    }
  };

  const dismissIssued = () => setIssued(null);

  return (
    <div className="space-y-6">
      <header>
        <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold text-ink outline-hidden">
          MCP 토큰
        </h1>
      </header>

      {error && (
        <p role="alert" className="rounded-sm bg-error-bg p-3 text-sm text-error-text">
          <ErrorText>{error}</ErrorText>
        </p>
      )}

      <SettingsSection title="새 토큰">
        <form
          onSubmit={onIssue}
          className="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_140px_auto]"
        >
          <FormField
            id="settings-mcp-name"
            label="토큰 이름"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={1}
            maxLength={120}
            data-testid="settings-mcp-name"
          />
          <FormSelect
            id="settings-mcp-expiry"
            label="만료"
            value={expiry}
            onChange={(e) => setExpiry(e.target.value as (typeof EXPIRY_OPTIONS)[number]['value'])}
          >
            {EXPIRY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </FormSelect>
          <button
            type="submit"
            {...pendingProps(saving)}
            className={buttonClassName({ className: 'mt-7' })}
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            {saving ? '발급 중…' : '발급'}
          </button>
        </form>
      </SettingsSection>

      {issued && (
        <SettingsSection title="발급 원문">
          <NewMcpToken key={issued} value={issued} onDismiss={dismissIssued} />
        </SettingsSection>
      )}

      <SettingsSection title="토큰 목록">
        <SettingsList
          items={tokens}
          loadError={loadError}
          onRetry={load}
          loading={loading}
          aria-label="MCP 토큰 목록"
          rowKey={(t) => t.token_id}
          empty="발급한 토큰이 없습니다. 위에서 이름을 입력해 새 토큰을 만들 수 있습니다."
          renderRow={(t) => (
            <>
              <p className="text-base font-semibold text-ink">{t.name}</p>
              <McpTokenDetails token={t} />
            </>
          )}
          renderActions={(t) => (
            <button
              type="button"
              title="회수"
              aria-label={`${t.name} 토큰 회수`}
              disabled={Boolean(t.revoked_at)}
              onClick={() => setPendingRevoke(t)}
              className="focus-ring inline-flex size-12 items-center justify-center rounded-sm text-error-text hover:bg-error-bg disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        />
      </SettingsSection>

      <ConfirmDialog
        open={pendingRevoke != null}
        tone="danger"
        title="이 토큰을 회수할까요?"
        description="이 토큰을 쓰는 도구는 바로 연결이 끊깁니다. 되돌릴 수 없으며, 다시 쓰려면 새 토큰을 발급해야 합니다."
        confirmLabel="회수"
        busy={revoking}
        onConfirm={() => void onRevoke()}
        onCancel={() => setPendingRevoke(null)}
        returnFocusRef={headingRef}
        testId="settings-mcp-revoke"
      >
        <p className="rounded-sm bg-surface-soft px-3 py-2 wrap-anywhere">{pendingRevoke?.name}</p>
      </ConfirmDialog>
    </div>
  );
}

/** 새로 받은 토큰. 복사하지 않았으면 닫거나 떠나기 전에 묻는다. */
function NewMcpToken({ value, onDismiss }: { value: string; onDismiss: () => void }) {
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // 공용 부품은 복사에 성공했는지 알려 주지 않는다. 같은 값을 한 번 더 복사해 확인한다.
  useEffect(() => {
    const node = box.current;
    const button = node?.querySelector('button[aria-label="토큰 복사"]');
    const onCopy = () => setCopied(true);
    const onClick = async () => {
      if (await copyText(value)) setCopied(true);
    };
    node?.addEventListener('copy', onCopy);
    button?.addEventListener('click', onClick);
    return () => {
      node?.removeEventListener('copy', onCopy);
      button?.removeEventListener('click', onClick);
    };
  }, [value]);
  return (
    <div ref={box}>
      <UncopiedGuard name="토큰" copied={copied} />
      <IssuedMcpToken
        value={value}
        onDismiss={() => leaveUnsaved(onDismiss)}
        testId="settings-mcp-issued"
      />
    </div>
  );
}
