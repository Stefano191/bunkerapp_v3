/**
 * Everything the chat knows, fed by one Socket.IO connection. Screens read it with
 * `useChat` and change it through its methods; every write goes to the live server.
 */
import type { ImagePickerAsset } from 'expo-image-picker';
import { z } from 'zod';

import {
  EMPTY_THREAD,
  mergeLatest,
  mergeLive,
  mergeOlder,
  outgoingText,
  removeMessage,
  type Me,
  type Thread,
} from './model';
import {
  countSchema,
  createdSchema,
  deletedSchema,
  EVENTS,
  groupsSchema,
  membersSchema,
  pageSchema,
  type Group,
  type Member,
} from './protocol';
import type { ChatSocket } from './socket';

const TIMEOUT_MS = 20_000;
const REFRESH_DELAY_MS = 400;
const RECONNECT_DELAY_MS = 3000;
export const MAX_PICTURES = 10;

export type Connection = 'connecting' | 'online' | 'offline' | 'refused';

/** A picture chosen for the message being written; it uploads right away. */
export type Attachment = {
  key: number;
  asset: ImagePickerAsset;
  status: 'uploading' | 'ready' | 'failed';
  url?: string;
};

/** A message on its way to the server. */
export type Pending = {
  key: number;
  text: string;
  pictures: { uri: string; url: string }[];
  status: 'sending' | 'failed';
  /** The newest message when it was written; anything after could be this one. */
  after: number;
  /** Set when the server may have received it even though it did not answer. */
  unsure?: boolean;
  imageIds?: number[];
};

export type Conversation = Thread & {
  group: Group | null;
  status: 'loading' | 'ready' | 'error';
  loadingOlder: boolean;
  olderFailed: boolean;
  /** Oldest first. */
  pending: Pending[];
  /** The oldest message that was unread on opening. */
  unreadFrom?: number;
};

export type ChatState = {
  connection: Connection;
  groups: Group[] | null;
  groupsFailed: boolean;
  unread: number;
  conversations: Record<number, Conversation | undefined>;
  drafts: Record<number, string | undefined>;
  attachments: Record<number, Attachment[] | undefined>;
};

export type PictureService = {
  upload(groupId: number, asset: ImagePickerAsset, uploadId: number): Promise<string>;
  save(groupId: number, urls: string[]): Promise<number[]>;
  remove(url: string): Promise<unknown>;
};

export type DraftStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
};

export class ChatError extends Error {
  constructor(readonly reason: 'offline' | 'timeout' | 'refused' | 'format') {
    super(reason);
  }
}

export type NewGroup = {
  name: string;
  description: string;
  members: number[];
  isPublic: boolean;
  isSupport: boolean;
};

const EMPTY_CONVERSATION: Conversation = {
  ...EMPTY_THREAD,
  group: null,
  status: 'loading',
  loadingOlder: false,
  olderFailed: false,
  pending: [],
};

export const conversationOf = (state: ChatState, groupId: number): Conversation =>
  state.conversations[groupId] ?? EMPTY_CONVERSATION;

export class ChatStore {
  private state: ChatState = {
    connection: 'connecting',
    groups: null,
    groupsFailed: false,
    unread: 0,
    conversations: {},
    drafts: {},
    attachments: {},
  };
  private listeners = new Set<() => void>();
  private running = false;
  private foreground = true;
  private nextKey = 1;
  /** How many views show each conversation. */
  private opened = new Map<number, number>();
  private loading = new Map<number, { done: Promise<void>; pushed: Set<number> }>();
  /** Message ids already marked as read. */
  private reported = new Set<number>();
  private sends = new Map<number, Promise<void>>();
  private uploads: Promise<void> = Promise.resolve();
  private uploadIds = new Map<number, number>();
  private groupsRequest = 0;
  private refreshTimer?: ReturnType<typeof setTimeout>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private draftTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private socket: ChatSocket,
    readonly me: Me,
    private pictures: PictureService,
    private storage?: DraftStorage,
  ) {}

  // --- Reading --------------------------------------------------------------

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private set(change: Partial<ChatState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  private patch(groupId: number, change: (c: Conversation) => Partial<Conversation>) {
    const current = conversationOf(this.state, groupId);
    this.set({
      conversations: {
        ...this.state.conversations,
        [groupId]: { ...current, ...change(current) },
      },
    });
  }

  // --- Connection --------------------------------------------------------------

  start() {
    if (this.running) return;
    this.running = true;
    for (const [event, listener] of this.handlers) this.socket.on(event, listener);
    this.socket.connect();
    this.restoreDrafts();
  }

  stop() {
    this.running = false;
    for (const [event, listener] of this.handlers) this.socket.off(event, listener);
    clearTimeout(this.refreshTimer);
    clearTimeout(this.reconnectTimer);
    if (this.draftTimer) this.saveDrafts();
    this.socket.disconnect();
  }

  retryConnection = () => {
    this.set({ connection: 'connecting' });
    this.socket.disconnect();
    this.socket.connect();
  };

  setForeground(foreground: boolean) {
    this.foreground = foreground;
    if (!foreground || !this.running) return;
    // Phones drop connections of apps in the background.
    if (!this.socket.connected) this.socket.connect();
    for (const groupId of this.opened.keys()) this.markRead(groupId);
  }

  private onConnect = () => {
    this.set({ connection: 'online' });
    this.refresh();
    for (const groupId of this.opened.keys()) this.refreshLatest(groupId);
  };

  private onDisconnect = (reason: string) => {
    if (reason === 'io client disconnect') return;
    this.set({ connection: 'offline' });
    // Socket.IO does not reconnect by itself when the server closed the connection.
    if (reason === 'io server disconnect') {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this.socket.connect(), RECONNECT_DELAY_MS);
    }
  };

  private onConnectError = () => {
    this.set({ connection: this.socket.active ? 'offline' : 'refused' });
  };

  // --- Live events -----------------------------------------------------------

  private onPage = (reply: unknown, isNew: boolean) => {
    const page = pageSchema.safeParse((reply as { data?: unknown } | undefined)?.data);
    if (!page.success || !page.data.group) return;
    const groupId = page.data.group.id;
    const loading = this.loading.get(groupId);
    for (const message of page.data.messages) loading?.pushed.add(message.id);
    if (this.state.conversations[groupId]) {
      this.patch(groupId, (c) => {
        let pending = c.pending;
        if (isNew) {
          // The broadcast can arrive before the answer to our own send.
          for (const message of page.data.messages) {
            const match = pending.findIndex(
              (p) =>
                message.userId === this.me.id && p.status === 'sending' && p.text === message.text,
            );
            if (match >= 0) pending = pending.filter((_, i) => i !== match);
          }
        }
        return { ...mergeLive(c, page.data), group: page.data.group, pending };
      });
      this.markRead(groupId);
    }
    this.scheduleRefresh();
  };

  private onDeleted = (reply: unknown) => {
    const id = deletedSchema.safeParse((reply as { data?: unknown } | undefined)?.data);
    if (id.success) this.forget(id.data);
    this.scheduleRefresh();
  };

  /** The event does not name the group, so every loaded conversation is checked. */
  private forget(messageId: number) {
    const conversations = { ...this.state.conversations };
    for (const [key, conversation] of Object.entries(conversations)) {
      const next = removeMessage(conversation!, messageId) as Conversation;
      conversations[Number(key)] = next;
    }
    this.set({ conversations });
  }

  private handlers: [string, (...args: any[]) => void][] = [
    ['connect', () => this.onConnect()],
    ['disconnect', (reason: string) => this.onDisconnect(reason)],
    ['connect_error', () => this.onConnectError()],
    [EVENTS.newMessage, (reply: unknown) => this.onPage(reply, true)],
    [EVENTS.edit, (reply: unknown) => this.onPage(reply, false)],
    [EVENTS.remove, (reply: unknown) => this.onDeleted(reply)],
    [EVENTS.groupChanged, () => this.scheduleRefresh()],
  ];

  // --- Requests ----------------------------------------------------------------

  /** Writes fail at once while offline, instead of being sent at some later moment. */
  private request<T extends z.ZodType>(
    event: string,
    data: unknown,
    schema: T,
    write = false,
  ): Promise<z.output<T>> {
    if (write && !this.socket.connected) return Promise.reject(new ChatError('offline'));
    return new Promise((resolve, reject) => {
      this.socket.timeout(TIMEOUT_MS).emit(event, data, (error, reply) => {
        if (error) return reject(new ChatError('timeout'));
        const answer = reply as { success?: unknown; data?: unknown } | undefined;
        if (!answer?.success) return reject(new ChatError('refused'));
        const parsed = schema.safeParse(answer.data);
        if (parsed.success) resolve(parsed.data);
        else reject(new ChatError('format'));
      });
    });
  }

  private scheduleRefresh() {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh(), REFRESH_DELAY_MS);
  }

  refresh = async () => {
    await Promise.all([this.loadGroups(), this.loadUnread()]);
  };

  private async loadGroups() {
    const request = ++this.groupsRequest;
    try {
      const groups = await this.request(EVENTS.groups, null, groupsSchema);
      if (request !== this.groupsRequest) return;
      // A conversation on screen counts as read.
      const seen = (g: Group) => this.foreground && this.opened.has(g.id);
      this.set({
        groups: groups.map((g) => (seen(g) ? { ...g, unread: 0 } : g)),
        groupsFailed: false,
      });
    } catch {
      if (request === this.groupsRequest) this.set({ groupsFailed: true });
    }
  }

  private async loadUnread() {
    try {
      this.set({ unread: await this.request(EVENTS.unreadCount, null, countSchema) });
    } catch {
      // The badge keeps its last value.
    }
  }

  // --- Conversations ------------------------------------------------------------

  /** Loads a conversation and marks it read while shown. Returns how to close it. */
  open(groupId: number): () => void {
    const views = this.opened.get(groupId) ?? 0;
    this.opened.set(groupId, views + 1);
    if (views === 0) {
      const unread = this.state.groups?.find((g) => g.id === groupId)?.unread ?? 0;
      this.patch(groupId, () => ({ unreadFrom: undefined, olderFailed: false }));
      this.refreshLatest(groupId, unread);
    }
    return () => {
      const left = (this.opened.get(groupId) ?? 1) - 1;
      if (left > 0) this.opened.set(groupId, left);
      else this.opened.delete(groupId);
    };
  }

  private async refreshLatest(groupId: number, unreadOnOpen = 0): Promise<void> {
    // A read already under way may predate what the caller is waiting for.
    await this.loading.get(groupId)?.done;
    const pushed = new Set<number>();
    const done = (async () => {
      if (conversationOf(this.state, groupId).status !== 'ready') {
        this.patch(groupId, () => ({ status: 'loading' }));
      }
      try {
        const page = await this.request(EVENTS.messages, { groupId }, pageSchema);
        this.patch(groupId, (c) => {
          const thread = mergeLatest(c, page, pushed);
          const unread = Math.min(unreadOnOpen, thread.messages.length);
          return {
            ...thread,
            group: page.group ?? c.group,
            status: 'ready',
            unreadFrom: c.unreadFrom ?? (unread > 0 ? thread.messages[unread - 1].id : undefined),
          };
        });
        this.markRead(groupId);
      } catch {
        this.patch(groupId, (c) => ({ status: c.status === 'ready' ? 'ready' : 'error' }));
      }
    })();
    this.loading.set(groupId, { done, pushed });
    await done;
    if (this.loading.get(groupId)?.done === done) this.loading.delete(groupId);
  }

  reload = (groupId: number) => this.refreshLatest(groupId);

  /** `retry` asks again after a failure; scrolling alone does not. */
  async loadOlder(groupId: number, retry = false) {
    const conversation = conversationOf(this.state, groupId);
    const oldest = conversation.messages.at(-1);
    if (
      conversation.status !== 'ready' ||
      conversation.complete ||
      conversation.loadingOlder ||
      (conversation.olderFailed && !retry) ||
      !oldest
    ) {
      return;
    }
    this.patch(groupId, () => ({ loadingOlder: true, olderFailed: false }));
    try {
      const page = await this.request(
        EVENTS.messages,
        { groupId, lastmessageid: oldest.id },
        pageSchema,
      );
      this.patch(groupId, (c) => ({ ...mergeOlder(c, page), loadingOlder: false }));
      this.markRead(groupId);
    } catch {
      this.patch(groupId, () => ({ loadingOlder: false, olderFailed: true }));
    }
  }

  /** As the old app did: tells the server which messages have been seen. */
  private markRead(groupId: number) {
    if (!this.foreground || !this.opened.has(groupId) || !this.socket.connected) return;
    const ids = conversationOf(this.state, groupId)
      .messages.map((m) => m.id)
      .filter((id) => !this.reported.has(id));
    if (ids.length === 0) return;
    ids.forEach((id) => this.reported.add(id));
    const group = this.state.groups?.find((g) => g.id === groupId);
    if (group?.unread) {
      this.set({
        groups: this.state.groups!.map((g) => (g.id === groupId ? { ...g, unread: 0 } : g)),
        unread: Math.max(0, this.state.unread - group.unread),
      });
    }
    this.request(EVENTS.markRead, { messageIds: ids.join(',') }, z.unknown(), true)
      .then(() => this.scheduleRefresh())
      .catch(() => ids.forEach((id) => this.reported.delete(id)));
  }

  // --- Writing ------------------------------------------------------------------

  setDraft(groupId: number, text: string) {
    this.set({ drafts: { ...this.state.drafts, [groupId]: text || undefined } });
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.saveDrafts(), 500);
  }

  private get draftKey() {
    return `historicalwartracker.chat-drafts.${this.me.id}`;
  }

  private saveDrafts() {
    clearTimeout(this.draftTimer);
    this.draftTimer = undefined;
    this.storage
      ?.setItem(this.draftKey, JSON.stringify(this.state.drafts))
      .catch(() => undefined);
  }

  private async restoreDrafts() {
    try {
      const saved = await this.storage?.getItem(this.draftKey);
      const drafts = z.record(z.string(), z.string()).safeParse(JSON.parse(saved ?? 'null'));
      // Text typed meanwhile wins.
      if (drafts.success) this.set({ drafts: { ...drafts.data, ...this.state.drafts } });
    } catch {
      // Unreadable drafts are not worth an error.
    }
  }

  private setAttachments(groupId: number, change: (list: Attachment[]) => Attachment[]) {
    const list = change(this.state.attachments[groupId] ?? []);
    this.set({ attachments: { ...this.state.attachments, [groupId]: list } });
  }

  attach(groupId: number, assets: ImagePickerAsset[]) {
    const current = this.state.attachments[groupId] ?? [];
    // The server groups the pictures of one message by this id.
    if (current.length === 0) this.uploadIds.set(groupId, Date.now());
    const added = assets
      .slice(0, MAX_PICTURES - current.length)
      .map((asset): Attachment => ({ key: this.nextKey++, asset, status: 'uploading' }));
    this.setAttachments(groupId, (list) => [...list, ...added]);
    for (const item of added) this.upload(groupId, item.key);
  }

  retryUpload(groupId: number, key: number) {
    this.setAttachments(groupId, (list) =>
      list.map((a) => (a.key === key ? { ...a, status: 'uploading' } : a)),
    );
    this.upload(groupId, key);
  }

  /** One at a time, which keeps memory and mobile bandwidth modest. */
  private upload(groupId: number, key: number) {
    const find = () => this.state.attachments[groupId]?.find((a) => a.key === key);
    const change = (next: Partial<Attachment>) =>
      this.setAttachments(groupId, (list) =>
        list.map((a) => (a.key === key ? { ...a, ...next } : a)),
      );
    this.uploads = this.uploads.then(async () => {
      const item = find();
      if (!item || !this.running) return;
      try {
        const url = await this.pictures.upload(groupId, item.asset, this.uploadIds.get(groupId)!);
        if (find()) change({ status: 'ready', url });
        // Removed while uploading.
        else this.pictures.remove(url).catch(() => undefined);
      } catch {
        change({ status: 'failed' });
      }
    });
  }

  detach(groupId: number, key: number) {
    const item = this.state.attachments[groupId]?.find((a) => a.key === key);
    this.setAttachments(groupId, (list) => list.filter((a) => a.key !== key));
    if (item?.url) this.pictures.remove(item.url).catch(() => undefined);
  }

  /** Swaps a chosen picture for an edited copy; the old temporary upload is removed. */
  replace(groupId: number, key: number, asset: ImagePickerAsset) {
    const item = this.state.attachments[groupId]?.find((a) => a.key === key);
    if (!item) return;
    if (item.url) this.pictures.remove(item.url).catch(() => undefined);
    // A new key, so an upload of the old picture still under way is thrown away.
    const next = this.nextKey++;
    this.setAttachments(groupId, (list) =>
      list.map((a) => (a.key === key ? { key: next, asset, status: 'uploading' } : a)),
    );
    this.upload(groupId, next);
  }

  /** Sends the draft and the uploaded pictures. False when there is nothing to send. */
  send(groupId: number, value: string): boolean {
    const text = outgoingText(value);
    const attachments = this.state.attachments[groupId] ?? [];
    const ready = attachments.filter((a) => a.status === 'ready');
    if (attachments.some((a) => a.status === 'uploading') || (!text && ready.length === 0)) {
      return false;
    }
    const pending: Pending = {
      key: this.nextKey++,
      text,
      pictures: ready.map((a) => ({ uri: a.asset.uri, url: a.url! })),
      status: 'sending',
      after: conversationOf(this.state, groupId).messages[0]?.id ?? 0,
    };
    this.patch(groupId, (c) => ({ pending: [...c.pending, pending], unreadFrom: undefined }));
    this.setAttachments(groupId, (list) => list.filter((a) => a.status !== 'ready'));
    this.setDraft(groupId, '');
    this.queue(groupId, pending.key);
    return true;
  }

  /** Messages of one group leave in the order they were written. */
  private queue(groupId: number, key: number) {
    const previous = this.sends.get(groupId) ?? Promise.resolve();
    this.sends.set(
      groupId,
      previous.then(() => this.deliver(groupId, key)),
    );
  }

  private findPending(groupId: number, key: number) {
    return conversationOf(this.state, groupId).pending.find((p) => p.key === key);
  }

  private changePending(groupId: number, key: number, next: Partial<Pending> | null) {
    this.patch(groupId, (c) => ({
      pending: next
        ? c.pending.map((p) => (p.key === key ? { ...p, ...next } : p))
        : c.pending.filter((p) => p.key !== key),
    }));
  }

  private async deliver(groupId: number, key: number) {
    const pending = this.findPending(groupId, key);
    if (!pending) return;
    try {
      let ids = pending.imageIds;
      if (!ids && pending.pictures.length > 0) {
        ids = await this.pictures.save(
          groupId,
          pending.pictures.map((p) => p.url),
        );
        this.changePending(groupId, key, { imageIds: ids });
      }
      await this.request(
        EVENTS.send,
        { chatgroupid: groupId, message: pending.text, uploadedImageIds: ids ?? [] },
        z.unknown(),
        true,
      );
      // Reads the message back in case no broadcast reaches this device.
      await this.refreshLatest(groupId);
      this.changePending(groupId, key, null);
      this.scheduleRefresh();
    } catch (error) {
      this.changePending(groupId, key, {
        status: 'failed',
        unsure: error instanceof ChatError && error.reason === 'timeout',
      });
    }
  }

  async retrySend(groupId: number, key: number) {
    const pending = this.findPending(groupId, key);
    if (pending?.status !== 'failed') return;
    this.changePending(groupId, key, { status: 'sending' });
    if (pending.unsure) {
      // Sending it twice is worse than checking first.
      await this.refreshLatest(groupId);
      const arrived = conversationOf(this.state, groupId).messages.some(
        (m) => m.id > pending.after && m.userId === this.me.id && m.text === pending.text,
      );
      if (arrived) return this.changePending(groupId, key, null);
    }
    this.queue(groupId, key);
  }

  discard(groupId: number, key: number) {
    const pending = this.findPending(groupId, key);
    this.changePending(groupId, key, null);
    // Pictures not yet saved with a message are removed again.
    if (pending && !pending.imageIds) {
      for (const p of pending.pictures) this.pictures.remove(p.url).catch(() => undefined);
    }
  }

  async edit(groupId: number, messageId: number, value: string) {
    const text = outgoingText(value);
    const data = await this.request(
      EVENTS.edit,
      { groupId, messageId, newMessage: text },
      z.unknown(),
      true,
    );
    if (!data) throw new ChatError('refused');
    const page = pageSchema.safeParse(data);
    this.patch(groupId, (c) =>
      page.success && page.data.messages.some((m) => m.id === messageId)
        ? mergeLive(c, page.data)
        : {
            messages: c.messages.map((m) =>
              m.id === messageId ? { ...m, text, editedAt: Date.now() } : m,
            ),
          },
    );
    this.scheduleRefresh();
  }

  async remove(groupId: number, messageId: number) {
    await this.request(EVENTS.remove, { groupId, messageId }, deletedSchema, true);
    this.forget(messageId);
    this.scheduleRefresh();
  }

  // --- Groups ---------------------------------------------------------------------

  members(groupId: number): Promise<Member[]> {
    return this.request(EVENTS.members, { groupId }, membersSchema);
  }

  /** People who can be added: those active in the chat recently. */
  candidates(notInGroupId?: number): Promise<Member[]> {
    return this.request(
      EVENTS.candidates,
      notInGroupId === undefined ? null : { notInGroupId },
      membersSchema,
    );
  }

  async create(group: NewGroup): Promise<number> {
    const { id } = await this.request(
      EVENTS.create,
      {
        name: group.name.trim(),
        description: group.description.trim(),
        members: group.members.map(String),
        public: group.isPublic,
        support: group.isSupport,
      },
      createdSchema,
      true,
    );
    await this.refresh();
    return id;
  }

  async invite(groupId: number, add: number[], remove: number[]) {
    await this.request(
      EVENTS.invite,
      { groupId, membersToAdd: add.map(String), membersToDelete: remove.map(String) },
      z.literal(true),
      true,
    );
    this.scheduleRefresh();
  }

  /** Leaving a private group; for a public one the server stops its notifications. */
  async leave(groupId: number) {
    await this.request(EVENTS.leave, { groupId }, z.unknown(), true);
    await this.refresh();
  }

  async setStatus(groupId: number, status: 0 | 1 | 2) {
    const ok = await this.request(EVENTS.status, { groupId, status }, z.unknown(), true);
    if (!ok) throw new ChatError('refused');
    await this.refresh();
  }
}
