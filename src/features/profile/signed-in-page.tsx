import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

import { Page } from '@/components/page';
import type { RemoteApi } from '@/data/remote/api';
import { useSession } from '@/state/session';

type Props = { title: string; children: (api: RemoteApi) => ReactNode };

/** A titled page that calls the server. */
export function SignedInPage({ title, children }: Props) {
  // Only missing for the moment in which signing out replaces the screen.
  const { api } = useSession();
  return (
    <Page title={title}>
      <Stack.Screen options={{ title }} />
      {api && children(api)}
    </Page>
  );
}

/** Route parameters are untrusted text; only positive whole numbers are user ids. */
export function parseUserId(value: string | string[] | undefined): number | undefined {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}
