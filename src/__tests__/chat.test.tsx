/** The chat's rules, and its screens against a scripted server. Nothing here is real. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Dimensions } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '@/i18n/instance';
import { ChatProvider } from '@/features/chat/chat-provider';
import { Conversation } from '@/features/chat/conversation';
import { ListPane } from '@/features/chat/list-pane';
import {
  buildRows,
  canDeleteGroup,
  canRemoveMember,
  cleanName,
  EMPTY_THREAD,
  filterGroups,
  mergeLatest,
  mergeLive,
  mergeOlder,
  outgoingText,
  removeMessage,
  splitLinks,
} from '@/features/chat/model';
import { EVENTS, groupsSchema, pageSchema } from '@/features/chat/protocol';
import type { ChatSocket } from '@/features/chat/socket';
import { ChatStore, conversationOf, type PictureService } from '@/features/chat/store';

jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('react-native-worklets', () => {
  const actual = jest.requireActual('react-native-worklets');
  return new Proxy(actual, {
    get: (target, key) => (key === 'getUIRuntimeHolder' ? undefined : target[key]),
  });
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), back: jest.fn() },
    usePathname: () => '/chat',
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('@/state/session', () => {
  const api = { service: 'https://api.test/location_service/api' };
  return { useSession: () => ({ api }) };
});
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true }) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

const ME = { id: 1, username: 'tester', rank: 10 };

// --- A scripted server --------------------------------------------------------

type Reply = { success: boolean; data?: unknown } | undefined;

class FakeSocket implements ChatSocket {
  connected = false;
  active = true;
  sent: { event: string; data: any }[] = [];
  private listeners = new Map<string, Set<(...args: any[]) => void>>();

  constructor(public replies: Record<string, (data: any) => Reply>) {}

  connect() {
    this.connected = true;
    this.fire('connect');
  }
  disconnect() {
    this.connected = false;
  }
  on(event: string, listener: (...args: any[]) => void) {
    this.listeners.set(event, (this.listeners.get(event) ?? new Set()).add(listener));
  }
  off(event: string, listener: (...args: any[]) => void) {
    this.listeners.get(event)?.delete(listener);
  }
  fire(event: string, arg?: unknown) {
    this.listeners.get(event)?.forEach((listener) => listener(arg));
  }
  timeout() {
    return {
      emit: (event: string, data: unknown, ack: (e: Error | null, r?: unknown) => void) => {
        this.sent.push({ event, data });
        const reply = this.replies[event]?.(data);
        Promise.resolve().then(() =>
          reply === undefined ? ack(new Error('timeout')) : ack(null, reply),
        );
      },
    };
  }
  events(name: string) {
    return this.sent.filter((s) => s.event === name).map((s) => s.data);
  }
}

const ok = (data: unknown) => ({ success: true, data });

const rawGroup = (id: number, change: object = {}) => ({
  id,
  name: `Group ${id}`,
  description: 'Invented',
  public: 1,
  only_show_messages_to_admins: 0,
  status: 0,
  creatoruserid: 2,
  created: '2026-01-01T10:00:00.000Z',
  last_message: 'Latest words',
  last_message_timestamp: '2026-01-02T10:00:00.000Z',
  unread_messages_count: 0,
  last_message_pictures_count: 0,
  ...change,
});

const rawMessage = (id: number, change: object = {}) => ({
  id,
  message: `Message ${id}`,
  timestamp: new Date(Date.UTC(2026, 0, 1, 10, id)).toISOString(),
  edited: 0,
  edited_timestamp: null,
  userid: 2,
  username: 'someone',
  app_rank: 0,
  profilepicture: '',
  ...change,
});

const rawPage = (ids: number[], total = ids.length, groupId = 5) => ({
  chatGroup: rawGroup(groupId),
  chatMessages: ids.map((id) => rawMessage(id)),
  chatPictures: [],
  howManyMessages: total,
});

const page = (ids: number[], total?: number) => pageSchema.parse(rawPage(ids, total));
const ids = (thread: { messages: { id: number }[] }) => thread.messages.map((m) => m.id);

// --- Rules -------------------------------------------------------------------

test('pages merge by id, older ones without gaps or repeats', () => {
  let thread = mergeLatest(EMPTY_THREAD, page([9, 8, 7], 6));
  thread = mergeOlder(thread, page([7, 6, 5], 6));
  expect(ids(thread)).toEqual([9, 8, 7, 6, 5]);
  expect(thread.complete).toBe(false);

  // Nothing new means the start was reached, whatever the count says.
  expect(mergeOlder(thread, page([5], 6)).complete).toBe(true);

  // A fresh read drops what was deleted meanwhile and keeps older pages.
  expect(ids(mergeLatest(thread, page([10, 9, 7], 6)))).toEqual([10, 9, 7, 6, 5]);
  // Too much happened to connect the two: older messages would leave a hole.
  expect(ids(mergeLatest(thread, page([30, 29], 20)))).toEqual([30, 29]);
});

test('live messages are added once; old edits outside the loaded range are not', () => {
  const thread = mergeLatest(EMPTY_THREAD, page([9, 8], 5));
  const edited = pageSchema.parse({
    chatMessages: [rawMessage(9, { message: 'Changed', edited: 1 }), rawMessage(10)],
  });
  const next = mergeLive(thread, edited);
  expect(ids(next)).toEqual([10, 9, 8]);
  expect(next.total).toBe(6);
  expect(next.messages[1]).toMatchObject({ text: 'Changed' });
  expect(next.messages[1].editedAt).not.toBeNull();

  expect(ids(mergeLive(next, page([2])))).toEqual([10, 9, 8]);
  expect(removeMessage(next, 9)).toMatchObject({ total: 5 });
});

test('rows group one person’s messages and separate days and unread ones', () => {
  const messages = pageSchema.parse({
    chatMessages: [
      rawMessage(4, { timestamp: '2026-01-02T12:00:00.000Z' }),
      rawMessage(3, { userid: 1 }),
      rawMessage(2),
      rawMessage(1),
    ],
  }).messages;
  const rows = buildRows(messages, ME, 2);
  expect(rows.map((r) => r.type)).toEqual([
    'message',
    'day',
    'message',
    'message',
    'unread',
    'message',
    'day',
  ]);
  const [, , own, unread, , oldest] = rows as Extract<(typeof rows)[number], { type: 'message' }>[];
  expect(own.own).toBe(true);
  expect(unread).toMatchObject({ first: true, last: true });
  expect(oldest).toMatchObject({ first: true, last: true });
});

test('the list filters by kind and keeps deactivated chats apart', () => {
  const groups = groupsSchema.parse([
    rawGroup(1, { name: 'Forten', unread_messages_count: 2 }),
    rawGroup(2, {
      only_show_messages_to_admins: 1,
      public: 0,
      status: 1,
      unread_messages_count: 4,
    }),
    rawGroup(3, { public: 0, last_message_timestamp: '2026-02-01T10:00:00.000Z' }),
    { broken: true },
  ]);
  expect(filterGroups(groups, 'all', '').active.map((g) => g.id)).toEqual([3, 1]);
  expect(filterGroups(groups, 'support', '').deactivated.map((g) => g.id)).toEqual([2]);
  expect(filterGroups(groups, 'private', '').active.map((g) => g.id)).toEqual([3]);
  expect(filterGroups(groups, 'unread', 'FORT').active.map((g) => g.id)).toEqual([1]);
  expect(filterGroups(groups, 'unread', '').deactivated).toEqual([]);
});

test('permissions follow the old app', () => {
  const [open, closed] = groupsSchema.parse([rawGroup(1), rawGroup(2, { public: 0 })]);
  const member = { userId: 7, username: 'x', rank: 10 };
  const moderator = { id: 2, username: 'm', rank: 5 };

  expect(canDeleteGroup(closed, ME)).toBe(true);
  expect(canDeleteGroup(open, ME)).toBe(false);
  expect(canDeleteGroup(open, { ...ME, id: 296 })).toBe(true);
  expect(canDeleteGroup(closed, moderator)).toBe(false);

  expect(canRemoveMember(closed, member, ME)).toBe(true);
  expect(canRemoveMember(open, member, ME)).toBe(false);
  // The creator may manage, but not remove someone of higher rank.
  expect(canRemoveMember(closed, member, moderator)).toBe(false);
});

test('text is cleaned for sending and links are found', () => {
  expect(outgoingText('  <b>a</b> < b & <script>c  ')).toBe('a < b & c');
  expect(cleanName('Forten <>#? van Utrecht')).toBe('Forten  van Utrecht');
  expect(splitLinks('See www.example.org/a_(b), or https://x.nl.')).toEqual([
    { text: 'See ' },
    { text: 'www.example.org/a_(b)', url: 'https://www.example.org/a_(b)' },
    { text: ', or ' },
    { text: 'https://x.nl', url: 'https://x.nl' },
    { text: '.' },
  ]);
  expect(splitLinks('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }]);
  expect(pageSchema.parse({ chatMessages: [rawMessage(1, { message: 'a &amp; b<br />c' })] })
    .messages[0].text).toBe('a & b\nc');
});

// --- The store ---------------------------------------------------------------

const pictures: PictureService = {
  upload: jest.fn(),
  save: jest.fn(async () => [11]),
  remove: jest.fn(async () => undefined),
};

const server = (change: Record<string, (data: any) => Reply> = {}) =>
  new FakeSocket({
    [EVENTS.groups]: () => ok([rawGroup(5, { unread_messages_count: 2 })]),
    [EVENTS.unreadCount]: () => ok(2),
    [EVENTS.messages]: (data) =>
      ok(data.lastmessageid ? rawPage([2, 1], 4) : rawPage([4, 3], 4)),
    [EVENTS.markRead]: () => ok(true),
    ...change,
  });

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

async function started(socket: FakeSocket) {
  const store = new ChatStore(socket, ME, pictures);
  store.start();
  await flush();
  return store;
}

afterEach(() => jest.clearAllMocks());

test('opening a conversation loads it, marks it read once and pages back', async () => {
  const socket = server();
  const store = await started(socket);
  expect(store.getState().unread).toBe(2);

  const close = store.open(5);
  await flush();
  expect(socket.events(EVENTS.markRead)).toEqual([{ messageIds: '4,3' }]);
  expect(store.getState().groups![0].unread).toBe(0);
  expect(conversationOf(store.getState(), 5).unreadFrom).toBe(3);

  await store.loadOlder(5);
  expect(socket.events(EVENTS.messages).at(-1)).toEqual({ groupId: 5, lastmessageid: 3 });
  expect(ids(conversationOf(store.getState(), 5))).toEqual([4, 3, 2, 1]);
  expect(conversationOf(store.getState(), 5).complete).toBe(true);
  expect(socket.events(EVENTS.markRead).at(-1)).toEqual({ messageIds: '2,1' });

  // Closed or in the background, nothing is marked as read.
  close();
  socket.fire(EVENTS.newMessage, ok(rawPage([5])));
  expect(ids(conversationOf(store.getState(), 5))[0]).toBe(5);
  expect(socket.events(EVENTS.markRead)).toHaveLength(2);

  // A deletion does not name its group.
  socket.fire(EVENTS.remove, ok({ messageId: 5 }));
  expect(ids(conversationOf(store.getState(), 5))[0]).toBe(4);
  store.stop();
});

test('a send that got no answer is not repeated once it turns out to have arrived', async () => {
  let arrived = false;
  const socket = server({
    [EVENTS.messages]: () =>
      ok({
        ...rawPage([4]),
        chatMessages: [
          ...(arrived ? [rawMessage(6, { userid: 1, message: 'Hi' })] : []),
          rawMessage(4),
        ],
      }),
    [EVENTS.send]: () => undefined,
  });
  const store = await started(socket);
  store.open(5);
  await flush();

  expect(store.send(5, '  Hi ')).toBe(true);
  await flush();
  const [pending] = conversationOf(store.getState(), 5).pending;
  expect(pending).toMatchObject({ text: 'Hi', status: 'failed', unsure: true });

  arrived = true;
  await store.retrySend(5, pending.key);
  await flush();
  expect(conversationOf(store.getState(), 5).pending).toEqual([]);
  expect(socket.events(EVENTS.send)).toHaveLength(1);
  store.stop();
});

test('while offline, writes fail at once instead of leaving later', async () => {
  const socket = server();
  const store = await started(socket);
  socket.disconnect();
  await expect(store.leave(5)).rejects.toMatchObject({ reason: 'offline' });
  store.send(5, 'Later?');
  await flush();
  expect(conversationOf(store.getState(), 5).pending[0].status).toBe('failed');
  expect(socket.events(EVENTS.leave)).toEqual([]);
  expect(socket.events(EVENTS.send)).toEqual([]);
  store.stop();
});

// --- The screens -------------------------------------------------------------

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const show = (store: ChatStore, child: React.ReactNode) => (
  <SafeAreaProvider initialMetrics={metrics}>
    <ChatProvider store={store}>{child}</ChatProvider>
  </SafeAreaProvider>
);

test('from the list into a chat: read, send, and see it fail and succeed', async () => {
  const size = { width: 390, height: 844, scale: 1, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
  let accept = false;
  const socket = server({ [EVENTS.send]: () => ({ success: accept, data: '' }) });
  const store = new ChatStore(socket, ME, pictures);
  const view = await render(show(store, <ListPane />));
  await flush();

  await fireEvent.press(screen.getByRole('button', { name: /^Group 5, Unread: 2/ }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/chat/[id]', params: { id: '5' } });

  await view.rerender(show(store, <Conversation groupId={5} />));
  await flush();
  expect(screen.getByText('Message 4')).toBeOnTheScreen();
  expect(screen.getByText('New messages')).toBeOnTheScreen();

  await fireEvent.changeText(screen.getByLabelText('Type your message here...'), 'Hallo');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  await flush();
  expect(socket.events(EVENTS.send)).toEqual([
    { chatgroupid: 5, message: 'Hallo', uploadedImageIds: [] },
  ]);
  expect(screen.getByText('Not sent')).toBeOnTheScreen();

  accept = true;
  await fireEvent.press(screen.getByRole('button', { name: 'Retry' }));
  await flush();
  expect(screen.queryByText('Not sent')).toBeNull();
  expect(socket.events(EVENTS.send)).toHaveLength(2);

  // A message someone else sends shows up by itself.
  await act(async () => socket.fire(EVENTS.newMessage, ok(rawPage([9]))));
  expect(screen.getByText('Message 9')).toBeOnTheScreen();
  await view.unmount();
});

test('a deactivated chat cannot be written in', async () => {
  const group = rawGroup(5, { status: 1 });
  const socket = server({
    [EVENTS.groups]: () => ok([group]),
    [EVENTS.messages]: () => ok({ ...rawPage([4]), chatGroup: group }),
  });
  const store = new ChatStore(socket, ME, pictures);
  const view = await render(show(store, <Conversation groupId={5} />));
  await flush();

  expect(screen.getByText(/has been deactivated/)).toBeOnTheScreen();
  expect(screen.queryByLabelText('Type your message here...')).toBeNull();
  await view.unmount();
});

test('an edited picture takes the place of the uploaded one, which is removed', async () => {
  const upload = pictures.upload as jest.Mock;
  upload.mockResolvedValueOnce('https://temp/original.jpg');
  upload.mockResolvedValueOnce('https://temp/edited.jpg');
  const store = await started(server());
  const asset = (uri: string) => ({ uri, width: 10, height: 10 });

  store.attach(5, [asset('file:///original.jpg')]);
  await flush();
  store.replace(5, store.getState().attachments[5]![0].key, asset('file:///edited.jpg'));
  await flush();

  expect(pictures.remove).toHaveBeenCalledWith('https://temp/original.jpg');
  expect(store.getState().attachments[5]).toEqual([
    expect.objectContaining({
      asset: asset('file:///edited.jpg'),
      status: 'ready',
      url: 'https://temp/edited.jpg',
    }),
  ]);
  store.stop();
});
