/**
 * The chat service's Socket.IO events and the shape of its replies, as the old web
 * app used them. Replies are `{ success, data }`, as acknowledgements and broadcasts.
 */
import { z } from 'zod';

import { decodeEntities } from '@/data/remote/mappers';

export const EVENTS = {
  groups: 'get_groups',
  messages: 'get_messages',
  unreadCount: 'get_unread_messages_count',
  send: 'send_message',
  newMessage: 'new_message',
  candidates: 'get_members_create_group',
  members: 'get_members_in_group',
  create: 'create_group',
  invite: 'invite_users_to_group',
  groupChanged: 'new_group',
  status: 'change_chat_group_status',
  leave: 'leave_group',
  edit: 'edit_message',
  remove: 'delete_message',
  markRead: 'remove_notifications',
} as const;

/** Group status values; 2 deletes the group. */
export const STATUS = { active: 0, disabled: 1, deleted: 2 } as const;

const int = z.coerce.number().int();
const number = z.coerce.number().catch(0);
const text = z
  .string()
  .nullish()
  .catch('')
  .transform((v) => v ?? '');
/** Line breaks arrive as `<br>`; everything else is shown as typed. */
const body = text.transform((v) => decodeEntities(v.replace(/<br\s*\/?>/gi, '\n')));
const time = z
  .union([z.string(), z.number()])
  .nullish()
  .catch(null)
  .transform((v) => {
    const ms = v === null || v === undefined || v === '' ? NaN : new Date(v).getTime();
    return Number.isFinite(ms) ? ms : 0;
  });

/** Keeps the readable rows, so one odd record does not hide the whole list. */
const rows = <T extends z.ZodType>(row: T) =>
  z
    .array(z.unknown())
    .nullish()
    .transform((list) =>
      (list ?? []).flatMap((item): z.output<T>[] => {
        const result = row.safeParse(item);
        return result.success ? [result.data] : [];
      }),
    );

export const groupSchema = z
  .object({
    id: int,
    name: body,
    description: body,
    public: number,
    only_show_messages_to_admins: number,
    status: number,
    creatoruserid: number,
    created: time,
    last_message: body,
    last_message_timestamp: time,
    unread_messages_count: number,
    last_message_pictures_count: number,
  })
  .transform((g) => ({
    id: g.id,
    name: g.name,
    description: g.description,
    isPublic: g.public === 1,
    isSupport: g.only_show_messages_to_admins === 1,
    active: g.status === STATUS.active,
    creatorId: g.creatoruserid,
    created: g.created,
    lastText: g.last_message,
    lastAt: g.last_message_timestamp,
    lastPictures: g.last_message_pictures_count,
    unread: g.unread_messages_count,
  }));
export type Group = z.output<typeof groupSchema>;

export const groupsSchema = rows(groupSchema);

const messageSchema = z
  .object({
    id: int,
    message: body,
    timestamp: time,
    edited: number,
    edited_timestamp: time,
    userid: int,
    username: text,
    app_rank: number,
    profilepicture: text,
  })
  .transform((m) => ({
    id: m.id,
    text: m.message,
    at: m.timestamp,
    editedAt: m.edited === 1 ? m.edited_timestamp || m.timestamp : null,
    userId: m.userid,
    username: m.username,
    rank: m.app_rank,
    avatar: m.profilepicture,
  }));
export type Message = z.output<typeof messageSchema>;

const pictureSchema = z
  .object({ chatmessageid: int, dir: text.pipe(z.string().min(1)), username: text })
  .transform((p) => ({ messageId: p.chatmessageid, dir: p.dir, username: p.username }));
export type Picture = z.output<typeof pictureSchema>;

/** The reply to reading, editing and broadcasting messages. */
export const pageSchema = z
  .object({
    chatGroup: groupSchema.nullish().catch(null),
    chatMessages: rows(messageSchema),
    chatPictures: rows(pictureSchema),
    howManyMessages: z.coerce.number().int().optional().catch(undefined),
  })
  .transform((page) => ({
    group: page.chatGroup ?? null,
    messages: page.chatMessages,
    pictures: page.chatPictures,
    total: page.howManyMessages,
  }));
export type Page = z.output<typeof pageSchema>;

export const deletedSchema = z
  .object({ messageId: int })
  .transform((d) => d.messageId);

const memberSchema = z
  .object({ userid: int, username: text, app_rank: number })
  .transform((m) => ({ userId: m.userid, username: m.username, rank: m.app_rank }));
export type Member = z.output<typeof memberSchema>;
export const membersSchema = rows(memberSchema);

export const createdSchema = z.object({ id: int });
export const countSchema = z.coerce.number().int().min(0);
