import type { ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { friendlyErrorText } from '@pinvi/domain';
import { View, Text } from 'react-native';
import { Button, EmptyState, ErrorBanner, ErrorView, Loading, Subheading } from './ui';

export function RequestFeedback({ error, notice }: { error: unknown; notice?: string }) {
  if (error) return <ErrorBanner message={friendlyErrorText(error)} />;
  if (!notice) return null;
  return (
    <Text accessibilityLiveRegion="polite" className="text-sm text-ink">
      {notice}
    </Text>
  );
}

export function AccountRequests<T>({
  title,
  empty,
  query,
  children,
}: {
  title: string;
  empty: string;
  query: UseQueryResult<{ items: T[] }>;
  children: (items: T[]) => ReactNode;
}) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <Subheading className="flex-1">{title}</Subheading>
        <Button
          label="새로고침"
          variant="secondary"
          loading={query.isFetching}
          onPress={() => void query.refetch()}
        />
      </View>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ErrorView message={friendlyErrorText(query.error)} onRetry={() => void query.refetch()} />
      ) : query.data.items.length ? (
        children(query.data.items)
      ) : (
        <EmptyState title={empty} />
      )}
    </View>
  );
}
