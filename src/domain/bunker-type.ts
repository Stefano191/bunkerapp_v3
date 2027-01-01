/** A standardised structure design, shared by every site built to it. */
export type BunkerType = {
  id: string;
  name: string;
  /** Construction class, e.g. "Regelbau" or "VF". */
  series?: string;
  purpose?: string;
  originalName?: string;
  crew?: string;
  rooms?: string;
  wallStrength?: string;
  concrete?: string;
  numberBuilt?: string;
  builtFrom?: string;
  builtIn?: string;
  description?: string;
  drawingUrl?: string;
  thumbnailUrl?: string;
  /** Sites of this type in the data set, and how many of those are demolished. */
  knownSites?: number;
  demolishedSites?: number;
};

export type LocationExtras = {
  areaName?: string;
  bunkerType?: BunkerType;
  photoCount?: number;
};

export const NEARBY_RADII_KM = [5, 10, 25, 100] as const;

export type NearbyCounts = { radiusKm: number; count: number }[];
