import { useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';
import { FlatList, StyleSheet } from 'react-native';

import { space } from '@/theme';

export type MessageListHandle = { toLatest: () => void };

export type MessageListProps<T> = {
  ref?: Ref<MessageListHandle>;
  /** Newest first. */
  data: T[];
  keyExtractor: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  /** Above the oldest message. */
  header?: ReactNode;
  /** The oldest loaded message is coming into view. */
  onStartReached: () => void;
  /** Scrolled away from the newest messages, or back. */
  onAwayChange: (away: boolean) => void;
};

const AWAY = 240;

export function MessageList<T>({
  ref,
  data,
  keyExtractor,
  renderItem,
  header,
  onStartReached,
  onAwayChange,
}: MessageListProps<T>) {
  const list = useRef<FlatList<T>>(null);
  const away = useRef(false);
  useImperativeHandle(
    ref,
    () => ({ toLatest: () => list.current?.scrollToOffset({ offset: 0, animated: true }) }),
    [],
  );

  return (
    <FlatList
      ref={list}
      inverted
      data={data}
      keyExtractor={keyExtractor}
      renderItem={({ item }) => <>{renderItem(item)}</>}
      // Inverted, so the footer sits at the top.
      ListFooterComponent={<>{header}</>}
      onEndReached={onStartReached}
      onEndReachedThreshold={0.4}
      onScroll={({ nativeEvent }) => {
        const next = nativeEvent.contentOffset.y > AWAY;
        if (next !== away.current) {
          away.current = next;
          onAwayChange(next);
        }
      }}
      scrollEventThrottle={64}
      // Keeps the place when new messages arrive while reading older ones.
      maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 40 }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingVertical: space.s, width: '100%', maxWidth: 820, alignSelf: 'center' },
});
