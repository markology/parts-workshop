export const IMPRESSION_BUCKETS = [
  "Emotions",
  "Thoughts",
  "Sensations",
  "Behaviors",
  "Others",
] as const;

export type ImpressionBucket = (typeof IMPRESSION_BUCKETS)[number];

export const PARTS_BANK_STATUSES = [
  "ACTIVE",
  "FADED",
  "MERGED",
  "SPLIT",
] as const;

export type PartsBankStatus = (typeof PARTS_BANK_STATUSES)[number];

export type PartsBankHistoryKind =
  | "shift"
  | "merge"
  | "split"
  | "fade"
  | "restore";

export type PartsBankHistoryEntry = {
  at: string;
  kind: PartsBankHistoryKind;
  summary: string;
  note?: string;
};

export type PartsBankPayload = {
  v: 1;
  name: string;
  label?: string;
  image?: string;
  partType?: string;
  customPartType?: string;
  age?: number;
  gender?: string;
  scratchpad?: string;
  needs?: string[];
  fears?: string[];
  insights?: string[];
  Emotions?: unknown;
  Thoughts?: unknown;
  Sensations?: unknown;
  Behaviors?: unknown;
  Others?: unknown;
  customImpressionBuckets?: unknown;
  history?: PartsBankHistoryEntry[];
  pinned?: boolean;
  moodTheme?: string;
  imageUrl?: string;
};

export type PartsBankImportMode = "light" | "full";

export type PartsBankListItem = {
  id: string;
  ciphertext: string;
  iv: string;
  keyVersion: number;
  schemaVersion: number;
  appearanceCount: number;
  mapIds: string[];
  status: PartsBankStatus;
  fadedAt: string | null;
  updatedAt: string;
};

export type DecryptedPartsBankEntry = PartsBankPayload & {
  partId: string;
  appearanceCount: number;
  mapIds: string[];
  status: PartsBankStatus;
  fadedAt: string | null;
  updatedAt: string;
};

export type EncryptedPartsBankWrite = {
  ciphertext: string;
  iv: string;
  keyVersion: number;
  schemaVersion: number;
  status?: PartsBankStatus;
  fadedAt?: string | null;
};
