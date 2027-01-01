/**
 * Chat rules without React or the network: merging pages and live messages, grouping
 * the conversation, filtering the list and who may do what (as in the old web app).
 */
import type { Group, Member, Message, Page, Picture } from './protocol';

export const BOT_USER_ID = 3178;
export const ADMIN_RANK = 10;
export const MESSAGE_MAX = 1000;
export const NAME_MIN = 5;
export const NAME_MAX = 50;
/** Messages of one person further apart than this start a new bubble group. */
const GROUP_GAP_MS = 10 * 60_000;

export type Me = { id: number; username: string; rank: number };

/** The signed-in user as the session token describes them. The server stays in charge. */
export function meFromToken(token: string): Me {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(payload)) as Record<string, unknown>;
    return {
      id: Number(claims.id) || 0,
      username: typeof claims.username === 'string' ? claims.username : '',
      rank: Number(claims.userrank) || 0,
    };
  } catch {
    return { id: 0, username: '', rank: 0 };
  }
}

// --- Messages ---------------------------------------------------------------

export type Thread = {
  /** Newest first. */
  messages: Message[];
  pictures: Picture[];
  /** How many messages the group has on the server. */
  total: number;
  /** Nothing older is left to load. */
  complete: boolean;
};

export const EMPTY_THREAD: Thread = { messages: [], pictures: [], total: 0, complete: false };

const byNewest = (a: Message, b: Message) => b.id - a.id;

function mergePictures(current: Picture[], added: Picture[]): Picture[] {
  if (added.length === 0) return current;
  const map = new Map(current.map((p) => [p.dir, p]));
  for (const picture of added) map.set(picture.dir, picture);
  return [...map.values()];
}

const done = (thread: Omit<Thread, 'complete'>, complete = false): Thread => ({
  ...thread,
  complete: complete || thread.messages.length >= thread.total,
});

/**
 * A fresh read of the newest messages. It is the truth for the range it covers, so
 * messages deleted while away disappear; older pages already loaded are kept when
 * they connect to it. `pushed` are messages that arrived while it was being read.
 */
export function mergeLatest(thread: Thread, page: Page, pushed?: ReadonlySet<number>): Thread {
  const latest = [...page.messages].sort(byNewest);
  const total = page.total ?? latest.length;
  if (latest.length === 0) {
    return { messages: [], pictures: [], total, complete: true };
  }
  const ids = new Set(latest.map((m) => m.id));
  const newest = latest[0].id;
  const oldest = latest[latest.length - 1].id;
  const connected = thread.messages.some((m) => ids.has(m.id));
  const arrived = thread.messages.filter((m) => m.id > newest && pushed?.has(m.id));
  const older = connected ? thread.messages.filter((m) => m.id < oldest) : [];
  return done(
    {
      messages: [...arrived, ...latest, ...older],
      pictures: mergePictures(connected ? thread.pictures : [], page.pictures),
      total: total + arrived.length,
    },
    connected && thread.complete,
  );
}

/** The next page towards the start of the conversation. */
export function mergeOlder(thread: Thread, page: Page): Thread {
  const known = new Set(thread.messages.map((m) => m.id));
  const added = page.messages.filter((m) => !known.has(m.id));
  return done(
    {
      messages: [...thread.messages, ...added].sort(byNewest),
      pictures: mergePictures(thread.pictures, page.pictures),
      total: thread.total,
    },
    // Without anything new, asking again would repeat forever.
    added.length === 0,
  );
}

/** New or edited messages pushed by the server. */
export function mergeLive(thread: Thread, page: Page): Thread {
  const map = new Map(thread.messages.map((m) => [m.id, m]));
  const oldest = thread.messages.at(-1)?.id;
  let added = 0;
  for (const message of page.messages) {
    if (!map.has(message.id)) {
      // An old edit outside the loaded range must not leave a gap above it.
      if (!thread.complete && oldest !== undefined && message.id < oldest) continue;
      added += 1;
    }
    map.set(message.id, message);
  }
  return done(
    {
      messages: [...map.values()].sort(byNewest),
      pictures: mergePictures(thread.pictures, page.pictures),
      total: thread.total + added,
    },
    thread.complete,
  );
}

export function removeMessage(thread: Thread, id: number): Thread {
  if (!thread.messages.some((m) => m.id === id)) return thread;
  return {
    ...thread,
    messages: thread.messages.filter((m) => m.id !== id),
    pictures: thread.pictures.filter((p) => p.messageId !== id),
    total: Math.max(0, thread.total - 1),
  };
}

/** Removes what looks like HTML before sending, as the old app did; "a < b" stays. */
export const outgoingText = (value: string) => value.replace(/<\/?[a-z][^<>]*>/gi, '').trim();

// --- The conversation as rows ------------------------------------------------

export type Row =
  | {
      type: 'message';
      key: string;
      message: Message;
      own: boolean;
      /** Top of a run by one person: shows the name and picture. */
      first: boolean;
      /** Bottom of a run. */
      last: boolean;
    }
  | { type: 'day'; key: string; at: number }
  | { type: 'unread'; key: string };

const dayOf = (at: number) => new Date(at).toDateString();

const joins = (older: Message, newer: Message) =>
  older.userId === newer.userId &&
  newer.at - older.at < GROUP_GAP_MS &&
  dayOf(older.at) === dayOf(newer.at);

/** Newest first, as an inverted list draws them. `unreadFrom` is the oldest unread id. */
export function buildRows(messages: Message[], me: Me, unreadFrom?: number): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];
    const older = messages[i + 1];
    const newer = messages[i - 1];
    const unreadStart = message.id === unreadFrom;
    rows.push({
      type: 'message',
      key: `m${message.id}`,
      message,
      own: message.userId === me.id,
      first: !older || !joins(older, message) || unreadStart,
      last: !newer || !joins(message, newer) || newer.id === unreadFrom,
    });
    if (unreadStart) rows.push({ type: 'unread', key: 'unread' });
    if (!older || dayOf(older.at) !== dayOf(message.at)) {
      rows.push({ type: 'day', key: `d${dayOf(message.at)}`, at: message.at });
    }
  }
  return rows;
}

// --- Links -------------------------------------------------------------------

export type TextPart = { text: string; url?: string };

const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;

/** Splits text into plain parts and web addresses. Only http(s) becomes a link. */
export function splitLinks(value: string): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;
  for (const match of value.matchAll(LINK)) {
    let link = match[0];
    // Punctuation and an unmatched closing bracket end the sentence, not the address.
    while (/[.,!?;:\]}]$/.test(link) || (link.endsWith(')') && !link.includes('('))) {
      link = link.slice(0, -1);
    }
    if (link.length === 0) continue;
    if (match.index > end) parts.push({ text: value.slice(end, match.index) });
    parts.push({ text: link, url: /^www\./i.test(link) ? `https://${link}` : link });
    end = match.index + link.length;
  }
  if (end < value.length) parts.push({ text: value.slice(end) });
  return parts;
}

// --- The list of conversations -------------------------------------------------

export type GroupKind = 'public' | 'private' | 'support';

export const kindOf = (group: Group): GroupKind =>
  group.isSupport ? 'support' : group.isPublic ? 'public' : 'private';

export const FILTERS = ['all', 'unread', 'public', 'private', 'support'] as const;
export type Filter = (typeof FILTERS)[number];

export const fold = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const recent = (a: Group, b: Group) => (b.lastAt || b.created) - (a.lastAt || a.created);

const matches = (group: Group, filter: Filter) =>
  filter === 'all' ||
  // Like the server's own count, unread leaves out deactivated conversations.
  (filter === 'unread' ? group.active && group.unread > 0 : kindOf(group) === filter);

/** Newest activity first, with deactivated conversations apart. */
export function filterGroups(groups: readonly Group[], filter: Filter, query: string) {
  const needle = fold(query.trim());
  const found = groups.filter(
    (g) =>
      matches(g, filter) &&
      (!needle || fold(`${g.name} ${g.description} ${g.lastText}`).includes(needle)),
  );
  return {
    active: found.filter((g) => g.active).sort(recent),
    deactivated: found.filter((g) => !g.active).sort(recent),
  };
}

// --- Who may do what ----------------------------------------------------------

export const canChangeMessage = (message: Message, me: Me) =>
  message.userId === me.id || me.rank === ADMIN_RANK;

export const hasProfile = (userId: number) => userId !== BOT_USER_ID;

export const canMessageUser = (userId: number, me: Me) => hasProfile(userId) && userId !== me.id;

/** Activating, deactivating and changing members. */
export const canManage = (group: Group, me: Me) =>
  group.creatorId === me.id || me.rank === ADMIN_RANK;

export const canDeleteGroup = (group: Group, me: Me) =>
  me.rank === ADMIN_RANK && (!group.isPublic || me.id === 296);

export const canRemoveMember = (group: Group, member: Member, me: Me) =>
  canManage(group, me) &&
  group.active &&
  !group.isPublic &&
  member.rank <= me.rank &&
  member.userId !== me.id;

// --- New conversations ---------------------------------------------------------

/** The characters the old app allowed in names and descriptions. */
const NOT_ALLOWED =
  /[^a-zA-Z0-9-_\/ ().,!&{}()\[\]–@\nßÆæØøÅåÞþÐðĲĳŁłÇçŒœäöüÄÖÜàáâãåāăąçćčèéêëēėęěîïíīįìłñńňòóôõøōœřśšșťțùúûūüųûűÿýžźżĀāĂăĒēĪīŌōŪū]/g;

export const cleanName = (value: string) => value.replace(NOT_ALLOWED, '').slice(0, NAME_MAX);

export const validName = (value: string) => {
  const length = value.trim().length;
  return length >= NAME_MIN && length <= NAME_MAX;
};

/** An existing private chat made for the same two people. */
export function findPrivateChat(groups: readonly Group[], me: string, other: string) {
  const names = new Set([`${me} & ${other}`, `${other} & ${me}`].map((n) => fold(cleanName(n))));
  return groups.find((g) => g.active && kindOf(g) === 'private' && names.has(fold(g.name)));
}

export function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}
