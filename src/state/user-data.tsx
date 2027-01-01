import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import {
  markVisited,
  toggleFavourite,
  toggleVisited,
  type PlaceSummary,
  type UserRecords,
} from '@/domain/user-data';
import { createUserDataRepository, type KeyValueStore } from '@/storage/user-data-repository';

type UserDataValue = {
  records: UserRecords;
  /** False until stored records are read; actions are ignored until then. */
  ready: boolean;
  warning: string | null;
  toggleFavourite: (locationId: string, summary?: PlaceSummary) => void;
  toggleVisited: (locationId: string, summary?: PlaceSummary) => void;
  markVisited: (locationId: string, summary?: PlaceSummary) => void;
};

const UserDataContext = createContext<UserDataValue | null>(null);

type Props = { children: ReactNode; store?: KeyValueStore };

export function UserDataProvider({ children, store = AsyncStorage }: Props) {
  const { t } = useTranslation();
  const [repository] = useState(() => createUserDataRepository(store));
  const [records, setRecords] = useState<UserRecords>({});
  const [ready, setReady] = useState(false);
  /** A translation key, so the warning follows the chosen language. */
  const [warning, setWarning] = useState<string | null>(null);
  const latest = useRef<UserRecords>({});
  // Stays false if storage could not be read, so existing data is never overwritten.
  const canPersist = useRef(false);

  useEffect(() => {
    let cancelled = false;
    repository.load().then(
      ({ records: stored, recovered }) => {
        if (cancelled) return;
        latest.current = stored;
        canPersist.current = true;
        setRecords(stored);
        setReady(true);
        if (recovered) {
          setWarning('app.errors.entriesUnreadable');
        }
      },
      () => {
        if (cancelled) return;
        setReady(true);
        setWarning('app.errors.savedUnreadable');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [repository]);

  const apply = useCallback(
    (change: (current: UserRecords) => UserRecords) => {
      const next = change(latest.current);
      latest.current = next;
      setRecords(next);
      if (!canPersist.current) return;
      repository.save(next).then(
        () => setWarning(null),
        () => setWarning('app.errors.changeNotSaved'),
      );
    },
    [repository],
  );

  const value: UserDataValue = {
    records,
    ready,
    warning: warning && t(warning),
    toggleFavourite: (id, summary) => {
      if (ready) apply((current) => toggleFavourite(current, id, new Date(), summary));
    },
    toggleVisited: (id, summary) => {
      if (ready) apply((current) => toggleVisited(current, id, new Date(), summary));
    },
    markVisited: (id, summary) => {
      if (ready) apply((current) => markVisited(current, id, new Date(), summary));
    },
  };

  return <UserDataContext value={value}>{children}</UserDataContext>;
}

export function useUserData(): UserDataValue {
  const value = use(UserDataContext);
  if (!value) throw new Error('useUserData needs a UserDataProvider');
  return value;
}
