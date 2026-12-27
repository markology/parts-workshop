import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockReq, createMockRes } from "@/lib/ai/testUtils";

const getServerSession = vi.fn();
const findUnique = vi.fn();
const completeTensionSessionTurn = vi.fn();

vi.mock("next-auth/next", () => ({
  getServerSession: (...args: unknown[]) => getServerSession(...args),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: (...args: unknown[]) => findUnique(...args),
    },
  },
}));

vi.mock("@/lib/authOptions", () => ({
  authOptions: {},
}));

vi.mock("@/lib/ai/provider", () => ({
  completeTensionSessionTurn: (...args: unknown[]) =>
    completeTensionSessionTurn(...args),
}));

describe("POST /api/ai/tension-session", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    findUnique.mockReset();
    completeTensionSessionTurn.mockReset();
  });

  it("returns 401 when the request is unauthenticated", async () => {
    getServerSession.mockResolvedValue(null);
    const handler = (await import("@/pages/api/ai/tension-session")).default;
    const res = createMockRes();

    await handler(
      createMockReq({
        method: "POST",
        body: {
          optionId: "freeform",
          messages: [{ role: "user", text: "Hello" }],
        },
      }),
      res
    );

    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
    expect(completeTensionSessionTurn).not.toHaveBeenCalled();
  });

  it("returns 403 when the user has explicitly turned AI off", async () => {
    getServerSession.mockResolvedValue({
      user: { id: "user-1", email: "a@example.com" },
    });
    findUnique.mockResolvedValue({
      preferences: { aiEnabled: false },
      email: "a@example.com",
    });
    const handler = (await import("@/pages/api/ai/tension-session")).default;
    const res = createMockRes();

    await handler(
      createMockReq({
        method: "POST",
        body: {
          optionId: "freeform",
          messages: [{ role: "user", text: "Hello" }],
        },
      }),
      res
    );

    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({
      error: "AI features require opt-in",
      code: "AI_OPT_IN_REQUIRED",
    });
    expect(completeTensionSessionTurn).not.toHaveBeenCalled();
  });

  it("returns the adapter reply by default when aiEnabled is unset", async () => {
    getServerSession.mockResolvedValue({
      user: { id: "user-1", email: "a@example.com" },
    });
    findUnique.mockResolvedValue({
      preferences: {},
      email: "a@example.com",
    });
    completeTensionSessionTurn.mockResolvedValue({
      reply: "What else comes up?",
      provider: "stub",
      model: "stub",
    });
    const handler = (await import("@/pages/api/ai/tension-session")).default;
    const res = createMockRes();

    await handler(
      createMockReq({
        method: "POST",
        body: {
          optionId: "freeform",
          messages: [{ role: "user", text: "Hello" }],
        },
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      reply: "What else comes up?",
      provider: "stub",
      model: "stub",
    });
  });
});
