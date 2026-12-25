import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import {
  generateJournalDek,
  generateMasterKey,
  unwrapJournalDek,
  wrapJournalDek,
} from "@/lib/crypto/keys";
import { encryptPayload, decryptPayload } from "@/lib/crypto/payload";
import { clearKeys, setJournalDek, setMasterKey } from "@/lib/crypto/keyHolder";
import { DalAuthorizationError, DalNotFoundError } from "@/lib/dal/errors";
import * as userKeys from "@/lib/dal/userKeys";
import {
  assertEncryptedJournalWrite,
  convertLegacyJournal,
  createEncryptedJournal,
  deleteEncryptedJournal,
  getEncryptedJournal,
  JournalPayloadError,
  listEncryptedJournals,
  toEncryptedJournalRecord,
  updateEncryptedJournal,
} from "./server";
import {
  payloadsEqual,
  sealLegacyJournalPayload,
  toJournalPayload,
} from "./payload";
import {
  convertLegacyJournalRecord,
  decryptJournalRecord,
} from "./client";
import type { EncryptedJournalRecord, JournalPayload } from "./types";

const db = new PrismaClient();

const OWNER_EMAIL = "journal-owner@test.parts";
const OTHER_EMAIL = "journal-other@test.parts";

const MARKER_TITLE = "JOURNAL_MARKER_TITLE_ZX9Q";
const MARKER_TEXT = "JOURNAL_MARKER_TEXT_ZX9Q_NEVER_PLAINTEXT";
const MARKER_SPEAKER = "JOURNAL_MARKER_SPEAKER_ZX9Q";
const THREAD_PART_ID = "part-young-exile";
const THREAD_MARKER_SELF = "THREAD_MARKER_SELF_ZX9Q";
const THREAD_MARKER_PART = "THREAD_MARKER_PART_ZX9Q";
const THREAD_MARKER_SELF2 = "THREAD_MARKER_SELF2_ZX9Q";

let ownerId: string;
let otherId: string;

function samplePayload(): JournalPayload {
  return toJournalPayload({
    title: MARKER_TITLE,
    content: null,
    contentJson: {
      root: {
        children: [{ type: "paragraph", children: [{ type: "text", text: MARKER_TEXT }] }],
      },
    },
    contentText: MARKER_TEXT,
    contentHtml: null,
    speakers: ["self", MARKER_SPEAKER],
  });
}

/** Exact JSON shape TextThreadEditor writes: id, speakerId, text, timestamp. */
function sampleThreadMessages() {
  return [
    {
      id: "msg-1",
      speakerId: "self",
      text: THREAD_MARKER_SELF,
      timestamp: "2026-12-24T07:00:00.000Z",
    },
    {
      id: "msg-2",
      speakerId: THREAD_PART_ID,
      text: THREAD_MARKER_PART,
      timestamp: "2026-12-24T07:00:01.000Z",
    },
    {
      id: "msg-3",
      speakerId: "self",
      text: THREAD_MARKER_SELF2,
      timestamp: "2026-12-24T07:00:02.000Z",
    },
  ];
}

function sampleThreadPayload(): JournalPayload {
  const messages = sampleThreadMessages();
  return toJournalPayload({
    title: null,
    content: null,
    // The editor hands the drawer a JSON string; toJournalPayload parses it.
    contentJson: JSON.stringify(messages),
    contentText: messages.map((message) => message.text).join(" "),
    contentHtml: null,
    speakers: ["self"],
  });
}

function threadMessagesFromPayload(payload: JournalPayload) {
  const parsed =
    typeof payload.contentJson === "string"
      ? JSON.parse(payload.contentJson)
      : payload.contentJson;
  return parsed as Array<{
    id: string;
    speakerId: string;
    text: string;
    timestamp: string;
  }>;
}

async function wipeUsers() {
  const users = await db.user.findMany({
    where: { email: { in: [OWNER_EMAIL, OTHER_EMAIL] } },
    select: { id: true },
  });
  const ids = users.map((user) => user.id);
  if (ids.length === 0) return;
  await db.journalEntry.deleteMany({ where: { userId: { in: ids } } });
  await db.userKey.deleteMany({ where: { userId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
}

async function ownerJournalDek() {
  const masterKey = await generateMasterKey(true);
  const dek = await generateJournalDek(true);
  const wrappedJournalKey = await wrapJournalDek(dek, masterKey);
  await userKeys.upsertUserKey(db, ownerId, ownerId, {
    wrappedMasterKey: "{}",
    wrappedJournalKey,
  });
  return { masterKey, dek, wrappedJournalKey };
}

beforeAll(async () => {
  await wipeUsers();
  const [owner, other] = await Promise.all([
    db.user.create({ data: { email: OWNER_EMAIL, name: "Journal Owner" } }),
    db.user.create({ data: { email: OTHER_EMAIL, name: "Journal Other" } }),
  ]);
  ownerId = owner.id;
  otherId = other.id;
});

beforeEach(async () => {
  clearKeys();
  vi.unstubAllGlobals();
  await db.journalEntry.deleteMany({
    where: { userId: { in: [ownerId, otherId] } },
  });
  await db.userKey.deleteMany({
    where: { userId: { in: [ownerId, otherId] } },
  });
});

afterAll(async () => {
  clearKeys();
  vi.unstubAllGlobals();
  await wipeUsers();
  await db.$disconnect();
});

describe("journal payload crypto", () => {
  it("round-trips title, content, and speakers", async () => {
    const dek = await generateJournalDek(true);
    const payload = samplePayload();
    const encrypted = await encryptPayload(payload, dek);
    const decrypted = toJournalPayload(
      await decryptPayload<JournalPayload>(encrypted, dek)
    );
    expect(payloadsEqual(payload, decrypted)).toBe(true);
    expect(encrypted.ciphertext).not.toContain(MARKER_TEXT);
    expect(encrypted.ciphertext).not.toContain(MARKER_TITLE);
  });

  it("round-trips a realistic multi-speaker text thread payload", async () => {
    const dek = await generateJournalDek(true);
    const payload = sampleThreadPayload();
    const encrypted = await encryptPayload(payload, dek);
    const decrypted = toJournalPayload(
      await decryptPayload<JournalPayload>(encrypted, dek)
    );
    expect(payloadsEqual(payload, decrypted)).toBe(true);

    const messages = threadMessagesFromPayload(decrypted);
    expect(messages.map((message) => message.speakerId)).toEqual([
      "self",
      THREAD_PART_ID,
      "self",
    ]);
    expect(messages.map((message) => message.text)).toEqual([
      THREAD_MARKER_SELF,
      THREAD_MARKER_PART,
      THREAD_MARKER_SELF2,
    ]);
    expect(encrypted.ciphertext).not.toContain(THREAD_MARKER_SELF);
    expect(encrypted.ciphertext).not.toContain(THREAD_MARKER_PART);
    expect(encrypted.ciphertext).not.toContain(THREAD_PART_ID);
  });

  it("wraps and unwraps the journal DEK with the master key", async () => {
    const masterKey = await generateMasterKey(true);
    const dek = await generateJournalDek(true);
    const wrapped = await wrapJournalDek(dek, masterKey);
    const unwrapped = await unwrapJournalDek(wrapped, masterKey, true);
    const payload = samplePayload();
    const encrypted = await encryptPayload(payload, dek);
    const decrypted = await decryptPayload<JournalPayload>(encrypted, unwrapped);
    expect(decrypted.contentText).toBe(MARKER_TEXT);
  });
});

describe("encrypted journal writes", () => {
  it("rejects plaintext content writes", () => {
    expect(() =>
      assertEncryptedJournalWrite({
        title: MARKER_TITLE,
        contentText: MARKER_TEXT,
        contentJson: "{}",
        speakers: ["self"],
      })
    ).toThrow(JournalPayloadError);

    expect(() =>
      assertEncryptedJournalWrite({
        ciphertext: "abc",
        iv: "def",
        title: MARKER_TITLE,
      })
    ).toThrow(JournalPayloadError);
  });

  it("stores ciphertext and wipes plaintext columns", async () => {
    const { dek } = await ownerJournalDek();
    const encrypted = await encryptPayload(samplePayload(), dek);
    const created = await createEncryptedJournal(db, ownerId, {
      ...encrypted,
      journalType: "normal",
    });

    const row = await db.journalEntry.findUnique({ where: { id: created.id } });
    expect(row?.ciphertext).toBe(encrypted.ciphertext);
    expect(row?.title).toBeNull();
    expect(row?.content).toBeNull();
    expect(row?.contentJson).toBeNull();
    expect(row?.contentText).toBeNull();
    expect(row?.contentHtml).toBeNull();
    expect(row?.speakers).toEqual([]);
    expect(JSON.stringify(row)).not.toContain(MARKER_TEXT);
    expect(JSON.stringify(row)).not.toContain(MARKER_TITLE);
  });
});

describe("legacy journal conversion", () => {
  async function createPlaintext(overrides?: {
    title?: string;
    contentText?: string;
    journalType?: string;
    nodeId?: string | null;
  }) {
    return db.journalEntry.create({
      data: {
        userId: ownerId,
        title: overrides?.title ?? MARKER_TITLE,
        contentJson: { text: overrides?.contentText ?? MARKER_TEXT },
        contentText: overrides?.contentText ?? MARKER_TEXT,
        speakers: ["self", MARKER_SPEAKER],
        journalType: overrides?.journalType ?? "normal",
        nodeId: overrides?.nodeId ?? null,
      },
    });
  }

  it("encrypts a plaintext entry after a matching round trip", async () => {
    const { dek } = await ownerJournalDek();
    const row = await createPlaintext();
    const record = toEncryptedJournalRecord(row, ownerId);
    const sealed = await sealLegacyJournalPayload(record.legacyPlaintext!, dek);
    expect(sealed).toBeTruthy();

    const converted = await convertLegacyJournal(db, ownerId, row.id, {
      ...sealed!.encrypted,
      expectedUpdatedAt: row.updatedAt.toISOString(),
    });

    expect(converted.ciphertext).toBeTruthy();
    expect(converted.legacyPlaintext).toBeUndefined();
    const stored = await db.journalEntry.findUnique({ where: { id: row.id } });
    expect(stored?.title).toBeNull();
    expect(stored?.contentText).toBeNull();
    expect(stored?.updatedAt.toISOString()).toBe(row.updatedAt.toISOString());
    const decrypted = await decryptPayload<JournalPayload>(
      {
        ciphertext: stored!.ciphertext!,
        iv: stored!.iv!,
        keyVersion: stored!.keyVersion ?? 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(decrypted.contentText).toBe(MARKER_TEXT);
  });

  it("converts a legacy multi-speaker text thread and keeps speakers intact", async () => {
    const { dek } = await ownerJournalDek();
    const messages = sampleThreadMessages();
    const row = await db.journalEntry.create({
      data: {
        userId: ownerId,
        title: null,
        contentJson: messages,
        contentText: messages.map((message) => message.text).join(" "),
        speakers: ["self"],
        journalType: "textThread",
        nodeId: "node-thread-legacy",
      },
    });
    const record = toEncryptedJournalRecord(row, ownerId);
    const sealed = await sealLegacyJournalPayload(record.legacyPlaintext!, dek);
    expect(sealed).toBeTruthy();

    const converted = await convertLegacyJournal(db, ownerId, row.id, {
      ...sealed!.encrypted,
      expectedUpdatedAt: row.updatedAt.toISOString(),
    });
    expect(converted.ciphertext).toBeTruthy();
    expect(converted.legacyPlaintext).toBeUndefined();

    const stored = await db.journalEntry.findUnique({ where: { id: row.id } });
    expect(stored?.title).toBeNull();
    expect(stored?.contentJson).toBeNull();
    expect(stored?.contentText).toBeNull();
    expect(stored?.speakers).toEqual([]);
    expect(stored?.journalType).toBe("textThread");
    expect(JSON.stringify(stored)).not.toContain(THREAD_MARKER_SELF);
    expect(JSON.stringify(stored)).not.toContain(THREAD_MARKER_PART);
    expect(JSON.stringify(stored)).not.toContain(THREAD_PART_ID);

    const decrypted = toJournalPayload(
      await decryptPayload<JournalPayload>(
        {
          ciphertext: stored!.ciphertext!,
          iv: stored!.iv!,
          keyVersion: stored!.keyVersion ?? 1,
          schemaVersion: 1,
        },
        dek
      )
    );
    const restored = threadMessagesFromPayload(decrypted);
    expect(restored.map((message) => message.speakerId)).toEqual([
      "self",
      THREAD_PART_ID,
      "self",
    ]);
    expect(restored.map((message) => message.text)).toEqual([
      THREAD_MARKER_SELF,
      THREAD_MARKER_PART,
      THREAD_MARKER_SELF2,
    ]);
    expect(decrypted.speakers).toEqual(["self"]);
  });

  it("leaves the entry untouched when the round trip fails", async () => {
    const row = await createPlaintext();
    const otherDek = await generateJournalDek(true);
    const sealed = await sealLegacyJournalPayload(
      toJournalPayload({
        title: row.title,
        contentJson: row.contentJson,
        contentText: row.contentText,
        speakers: row.speakers,
      }),
      otherDek
    );
    expect(sealed).toBeTruthy();

    const owner = await ownerJournalDek();
    const failed = await sealLegacyJournalPayload(
      {
        title: row.title,
        contentText: row.contentText,
        contentJson: row.contentJson,
        speakers: row.speakers,
      },
      owner.dek
    );
    expect(failed).toBeTruthy();

    // Tamper after sealing so decrypt/compare cannot succeed for a convert write.
    const tampered = {
      ...failed!.encrypted,
      ciphertext: failed!.encrypted.ciphertext.slice(0, -2) + "aa",
    };
    await expect(
      decryptPayload(tampered, owner.dek)
    ).rejects.toBeTruthy();

    const stored = await db.journalEntry.findUnique({ where: { id: row.id } });
    expect(stored?.ciphertext).toBeNull();
    expect(stored?.contentText).toBe(MARKER_TEXT);
    expect(stored?.title).toBe(MARKER_TITLE);
  });

  it("is safe to run twice", async () => {
    const { dek } = await ownerJournalDek();
    const row = await createPlaintext();
    const sealed = await sealLegacyJournalPayload(
      toJournalPayload({
        title: row.title,
        contentJson: row.contentJson,
        contentText: row.contentText,
        speakers: row.speakers,
      }),
      dek
    );

    const first = await convertLegacyJournal(db, ownerId, row.id, {
      ...sealed!.encrypted,
      expectedUpdatedAt: row.updatedAt.toISOString(),
    });
    const second = await convertLegacyJournal(db, ownerId, row.id, {
      ...sealed!.encrypted,
      expectedUpdatedAt: row.updatedAt.toISOString(),
    });
    expect(second.ciphertext).toBe(first.ciphertext);
    const stored = await db.journalEntry.findUnique({ where: { id: row.id } });
    expect(stored?.contentText).toBeNull();
  });

  it("lets two tabs convert without replacing the first ciphertext", async () => {
    const { dek } = await ownerJournalDek();
    const row = await createPlaintext();
    const payload = toJournalPayload({
      title: row.title,
      contentJson: row.contentJson,
      contentText: row.contentText,
      speakers: row.speakers,
    });
    const firstSeal = await sealLegacyJournalPayload(payload, dek);
    const secondSeal = await sealLegacyJournalPayload(payload, dek);

    const [first, second] = await Promise.all([
      convertLegacyJournal(db, ownerId, row.id, {
        ...firstSeal!.encrypted,
        expectedUpdatedAt: row.updatedAt.toISOString(),
      }),
      convertLegacyJournal(db, ownerId, row.id, {
        ...secondSeal!.encrypted,
        expectedUpdatedAt: row.updatedAt.toISOString(),
      }),
    ]);

    expect(first.ciphertext).toBeTruthy();
    expect(second.ciphertext).toBe(first.ciphertext);
    const stored = await db.journalEntry.findUnique({ where: { id: row.id } });
    expect(stored?.contentText).toBeNull();
    expect([firstSeal!.encrypted.ciphertext, secondSeal!.encrypted.ciphertext]).toContain(
      stored?.ciphertext
    );
  });

  it("does not overwrite a newer edit", async () => {
    const { dek } = await ownerJournalDek();
    const row = await createPlaintext();
    const sealed = await sealLegacyJournalPayload(
      toJournalPayload({
        title: row.title,
        contentJson: row.contentJson,
        contentText: row.contentText,
        speakers: row.speakers,
      }),
      dek
    );

    const newer = await encryptPayload(
      toJournalPayload({
        title: "newer title",
        contentText: "newer edit",
        contentJson: { text: "newer edit" },
        speakers: ["self"],
      }),
      dek
    );
    await updateEncryptedJournal(db, ownerId, row.id, {
      ...newer,
      journalType: "normal",
    });

    await expect(
      convertLegacyJournal(db, ownerId, row.id, {
        ...sealed!.encrypted,
        expectedUpdatedAt: row.updatedAt.toISOString(),
      })
    ).resolves.toMatchObject({ ciphertext: newer.ciphertext });

    const stored = await db.journalEntry.findUnique({ where: { id: row.id } });
    expect(stored?.ciphertext).toBe(newer.ciphertext);
    const decrypted = await decryptPayload<JournalPayload>(
      {
        ciphertext: stored!.ciphertext!,
        iv: stored!.iv!,
        keyVersion: 1,
        schemaVersion: 1,
      },
      dek
    );
    expect(decrypted.contentText).toBe("newer edit");
  });
});

describe("journal ownership", () => {
  it("stops a second user from reading, changing, or deleting an entry", async () => {
    const { dek } = await ownerJournalDek();
    const encrypted = await encryptPayload(samplePayload(), dek);
    const created = await createEncryptedJournal(db, ownerId, {
      ...encrypted,
      journalType: "textThread",
    });

    await expect(
      getEncryptedJournal(db, otherId, created.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      updateEncryptedJournal(db, otherId, created.id, encrypted)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    await expect(
      deleteEncryptedJournal(db, otherId, created.id)
    ).rejects.toBeInstanceOf(DalAuthorizationError);

    const stillThere = await getEncryptedJournal(db, ownerId, created.id);
    expect(stillThere.id).toBe(created.id);

    const listed = await listEncryptedJournals(db, otherId);
    expect(listed.entries).toEqual([]);
  });

  it("returns not found for a missing entry", async () => {
    await expect(
      getEncryptedJournal(db, ownerId, "missing-entry")
    ).rejects.toBeInstanceOf(DalNotFoundError);
  });
});

describe("journal client conversion", () => {
  it("does not PUT when the vault cannot seal the legacy payload", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const record: EncryptedJournalRecord = {
      id: "legacy-1",
      userId: ownerId,
      nodeId: null,
      mapId: null,
      partId: null,
      conflictId: null,
      journalType: "normal",
      contentVersion: 1,
      ciphertext: null,
      iv: null,
      keyVersion: null,
      schemaVersion: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      legacyPlaintext: {
        title: MARKER_TITLE,
        content: null,
        contentJson: { text: MARKER_TEXT },
        contentText: MARKER_TEXT,
        contentHtml: null,
        speakers: ["self"],
      },
    };

    const converted = await convertLegacyJournalRecord(record);
    expect(converted).toBe(false);
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).includes("/api/journal/entry/") &&
          init?.method === "PUT"
      )
    ).toBe(false);
  });

  it("decrypts ciphertext records for the UI", async () => {
    const masterKey = await generateMasterKey(true);
    const dek = await generateJournalDek(true);
    setMasterKey(masterKey);
    setJournalDek(dek);
    const encrypted = await encryptPayload(samplePayload(), dek);
    const record: EncryptedJournalRecord = {
      id: "enc-1",
      userId: ownerId,
      nodeId: "node-1",
      mapId: null,
      partId: null,
      conflictId: null,
      journalType: "normal",
      contentVersion: 1,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      keyVersion: encrypted.keyVersion,
      schemaVersion: encrypted.schemaVersion,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const decrypted = await decryptJournalRecord(record, dek);
    expect(decrypted.title).toBe(MARKER_TITLE);
    expect(decrypted.contentText).toBe(MARKER_TEXT);
    expect(decrypted.speakers).toEqual(["self", MARKER_SPEAKER]);
    expect(decrypted.journalType).toBe("normal");
  });
});

const AI_SESSION_MARKER_TITLE = "AI_SESSION_MARKER_TITLE_ZX9Q";
const AI_SESSION_MARKER_GUIDE = "AI_SESSION_MARKER_GUIDE_ZX9Q";
const AI_SESSION_MARKER_USER = "AI_SESSION_MARKER_USER_ZX9Q";

function sampleAiSessionPayload(): JournalPayload {
  return toJournalPayload({
    title: AI_SESSION_MARKER_TITLE,
    content: null,
    contentJson: {
      kind: "aiSession",
      optionId: "work-through-tension",
      title: AI_SESSION_MARKER_TITLE,
      messages: [
        {
          id: "guide-1",
          role: "guide",
          text: AI_SESSION_MARKER_GUIDE,
          timestamp: "2026-12-25T12:00:00.000Z",
        },
        {
          id: "user-1",
          role: "user",
          text: AI_SESSION_MARKER_USER,
          timestamp: "2026-12-25T12:00:01.000Z",
        },
      ],
    },
    contentText: `${AI_SESSION_MARKER_GUIDE}\n${AI_SESSION_MARKER_USER}`,
    contentHtml: null,
    speakers: ["self"],
  });
}

describe("aiSession journal encryption", () => {
  it("accepts aiSession as a journal type on encrypted writes", async () => {
    const { dek } = await ownerJournalDek();
    const encrypted = await encryptPayload(sampleAiSessionPayload(), dek);
    const write = assertEncryptedJournalWrite({
      ...encrypted,
      journalType: "aiSession",
    });
    expect(write.journalType).toBe("aiSession");
  });

  it("round-trips an encrypted aiSession and stores no plaintext", async () => {
    const { dek } = await ownerJournalDek();
    const payload = sampleAiSessionPayload();
    const encrypted = await encryptPayload(payload, dek);
    expect(encrypted.ciphertext).not.toContain(AI_SESSION_MARKER_TITLE);
    expect(encrypted.ciphertext).not.toContain(AI_SESSION_MARKER_GUIDE);
    expect(encrypted.ciphertext).not.toContain(AI_SESSION_MARKER_USER);

    const created = await createEncryptedJournal(db, ownerId, {
      ...encrypted,
      journalType: "aiSession",
      nodeId: "tension-critic-protector",
    });
    expect(created.journalType).toBe("aiSession");

    const stored = await db.journalEntry.findUnique({
      where: { id: created.id },
    });
    expect(stored?.journalType).toBe("aiSession");
    expect(stored?.title).toBeNull();
    expect(stored?.content).toBeNull();
    expect(stored?.contentJson).toBeNull();
    expect(stored?.contentText).toBeNull();
    expect(stored?.contentHtml).toBeNull();
    expect(JSON.stringify(stored)).not.toContain(AI_SESSION_MARKER_TITLE);
    expect(JSON.stringify(stored)).not.toContain(AI_SESSION_MARKER_GUIDE);
    expect(JSON.stringify(stored)).not.toContain(AI_SESSION_MARKER_USER);

    const loaded = await getEncryptedJournal(db, ownerId, created.id);
    const decrypted = await decryptJournalRecord(loaded, dek);
    expect(decrypted.journalType).toBe("aiSession");
    expect(decrypted.title).toBe(AI_SESSION_MARKER_TITLE);
    expect(decrypted.contentText).toContain(AI_SESSION_MARKER_USER);
    expect(payloadsEqual(payload, toJournalPayload(decrypted))).toBe(true);

    const updatedPayload = toJournalPayload({
      ...payload,
      contentText: `${payload.contentText}\nsecond turn`,
    });
    const updatedEncrypted = await encryptPayload(updatedPayload, dek);
    const updated = await updateEncryptedJournal(db, ownerId, created.id, {
      ...updatedEncrypted,
      journalType: "aiSession",
    });
    expect(updated.journalType).toBe("aiSession");
    const updatedRow = await db.journalEntry.findUnique({
      where: { id: created.id },
    });
    expect(updatedRow?.contentText).toBeNull();
    expect(JSON.stringify(updatedRow)).not.toContain("second turn");
    const updatedDecrypted = await decryptJournalRecord(updated, dek);
    expect(updatedDecrypted.contentText).toContain("second turn");
  });
});
