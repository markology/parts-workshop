import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockReq, createMockRes } from "@/lib/ai/testUtils";

const getServerSession = vi.fn();
const findUnique = vi.fn();
const update = vi.fn();

vi.mock("next-auth/next", () => ({
  getServerSession: (...args: unknown[]) => getServerSession(...args),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => findUnique(...args),
      update: (...args: unknown[]) => update(...args),
    },
  },
}));

vi.mock("@/lib/authOptions", () => ({
  authOptions: {},
}));

describe("GET/PATCH /api/account/ai-preferences", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    findUnique.mockReset();
    update.mockReset();
    delete process.env.AI_PROVIDER;
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.XAI_API_KEY;
  });

  it("returns 401 when unauthenticated", async () => {
    getServerSession.mockResolvedValue(null);
    const handler = (await import("@/pages/api/account/ai-preferences")).default;
    const res = createMockRes();

    await handler(createMockReq({ method: "GET" }), res);

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
  });

  it("GET returns aiEnabled true by default and never exposes secrets", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user-1" } });
    findUnique.mockResolvedValue({
      preferences: { theme: "dark", journalSort: "recent" },
    });
    const handler = (await import("@/pages/api/account/ai-preferences")).default;
    const res = createMockRes();

    await handler(createMockReq({ method: "GET" }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      aiEnabled: true,
      configuredProvider: "stub",
    });
    expect(JSON.stringify(res.body)).not.toMatch(/key|secret|token/i);
  });

  it("GET returns aiEnabled false when the user turned AI off", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user-1" } });
    findUnique.mockResolvedValue({
      preferences: { theme: "dark", aiEnabled: false },
    });
    const handler = (await import("@/pages/api/account/ai-preferences")).default;
    const res = createMockRes();

    await handler(createMockReq({ method: "GET" }), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      aiEnabled: false,
      configuredProvider: "stub",
    });
  });

  it("PATCH merges aiEnabled without wiping other preference keys", async () => {
    getServerSession.mockResolvedValue({ user: { id: "user-1" } });
    findUnique.mockResolvedValue({
      preferences: { theme: "dark", journalSort: "recent", aiEnabled: false },
    });
    update.mockResolvedValue({});
    const handler = (await import("@/pages/api/account/ai-preferences")).default;
    const res = createMockRes();

    await handler(
      createMockReq({ method: "PATCH", body: { aiEnabled: true } }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ aiEnabled: true });
    expect(update).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        preferences: {
          theme: "dark",
          journalSort: "recent",
          aiEnabled: true,
        },
      },
    });
  });
});
