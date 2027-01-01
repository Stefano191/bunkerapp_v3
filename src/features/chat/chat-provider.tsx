/** One chat connection for the whole signed-in app; signing out closes it. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';

import type { RemoteApi } from '@/data/remote/api';
import {
  deleteChatPicture,
  saveChatPictures,
  uploadChatPicture,
} from '@/data/remote/contributions';
import { toPhotoPart } from '@/features/uploads/photo-part';
import { useSession } from '@/state/session';

import { meFromToken } from './model';
import { createChatSocket } from './socket';
import { ChatStore, conversationOf, type ChatState, type PictureService } from './store';

const ChatContext = createContext<ChatStore | null>(null);

const pictureService = (api: RemoteApi): PictureService => ({
  upload: async (groupId, asset, uploadId) =>
    uploadChatPicture(api, { ...(await toPhotoPart(asset)), groupId, uploadId }),
  save: (groupId, urls) => saveChatPictures(api, groupId, urls),
  remove: (url) => deleteChatPicture(api, url),
});

export function createStore(api: RemoteApi) {
  const token = api.tileHeaders.Authorization;
  return new ChatStore(
    createChatSocket(token),
    meFromToken(token),
    pictureService(api),
    AsyncStorage,
  );
}

export function ChatProvider({ children, store }: { children: ReactNode; store?: ChatStore }) {
  const { api } = useSession();
  // Creating the store connects nothing; the effect below does.
  const own = useMemo(() => (store || !api ? null : createStore(api)), [api, store]);
  const value = store ?? own;

  useEffect(() => {
    if (!value) return;
    value.start();
    value.setForeground(AppState.currentState !== 'background');
    const subscription = AppState.addEventListener('change', (state) =>
      value.setForeground(state === 'active'),
    );
    return () => {
      subscription.remove();
      value.stop();
    };
  }, [value]);

  return <ChatContext value={value}>{children}</ChatContext>;
}

export function useChatStore(): ChatStore {
  const store = use(ChatContext);
  if (!store) throw new Error('useChatStore needs a ChatProvider');
  return store;
}

/** `select` must return a value from the state itself, not a new object. */
export function useChat<T>(select: (state: ChatState) => T): T {
  const store = useChatStore();
  return useSyncExternalStore(store.subscribe, () => select(store.getState()));
}

export function useConversation(groupId: number) {
  return useChat((state) => conversationOf(state, groupId));
}

const none = () => () => undefined;

/** For the menu, which also renders without a chat (in tests, for instance). */
export function useUnreadCount(): number {
  const store = use(ChatContext);
  return useSyncExternalStore(store?.subscribe ?? none, () => store?.getState().unread ?? 0);
}
