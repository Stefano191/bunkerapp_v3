import type { HistoricalLocation, Photo } from './location';

/**
 * Draft model for a later milestone; nothing creates these yet.
 * Status changes must be authorised on the server, never by the client.
 */
export type ModerationStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export type ContributionPayload =
  | { type: 'new-location'; location: Omit<HistoricalLocation, 'id' | 'origin'> }
  | { type: 'correction'; locationId: string; message: string }
  | { type: 'photo'; locationId: string; photo: Omit<Photo, 'id'> };

export type Contribution = {
  id: string;
  authorId: string;
  status: ModerationStatus;
  createdAt: string;
  reviewedAt?: string;
  moderatorNote?: string;
} & ContributionPayload;
