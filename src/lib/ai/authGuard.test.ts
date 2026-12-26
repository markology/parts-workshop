import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockReq, createMockRes } from "./testUtils";

const getServerSession = vi.fn();
const findUnique = vi.fn();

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

describe("requireAiAccess", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    findUnique.mockReset();
  });

  it("returns 401 when the request is unauthenticated", async () => {
    getServerSession.mockResolvedValue(null);
    const { requireAiAccess } = await import("./authGuard");
    const res = createMockRes();

    const access = await requireAiAccess(createMockReq(), res);

    expect(access).toBeNull();
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: "Unauthorized" });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("returns 403 AI_OPT_IN_REQUIRED when aiEnabled is missing", async () => {
    getServerSession.mockResolvedValue({
      user: { id: "user-1", email: "a@example.com" },
    });
    findUnique.mockResolvedValue({ preferences: null, email: "a@example.com" });
    const { requireAiAccess } = await import("./authGuard");
    const res = createMockRes();

    const access = await requireAiAccess(createMockReq(), res);

    expect(access).toBeNull();
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({
      error: "AI features require opt-in",
      code: "AI_OPT_IN_REQUIRED",
    });
  });

  it("returns 403 AI_OPT_IN_REQUIRED when aiEnabled is false", async () => {
    getServerSession.mockResolvedValue({
      user: { id: "user-1", email: "a@example.com" },
    });
    findUnique.mockResolvedValue({
      preferences: { aiEnabled: false, theme: "dark" },
      email: "a@example.com",
    });
    const { requireAiAccess } = await import("./authGuard");
    const res = createMockRes();

    const access = await requireAiAccess(createMockReq(), res);

    expect(access).toBeNull();
    expect(res.statusCode).toBe(403);
    expect(res.body).toEqual({
      error: "AI features require opt-in",
      code: "AI_OPT_IN_REQUIRED",
    });
  });

  it("passes when aiEnabled is true", async () => {
    getServerSession.mockResolvedValue({
      user: { id: "user-1", email: "a@example.com" },
    });
    findUnique.mockResolvedValue({
      preferences: { aiEnabled: true },
      email: "a@example.com",
    });
    const { requireAiAccess } = await import("./authGuard");
    const res = createMockRes();

    const access = await requireAiAccess(createMockReq(), res);

    expect(access).toEqual({ userId: "user-1", email: "a@example.com" });
    expect(res.statusCode).toBe(200);
  });
});
