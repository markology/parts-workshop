import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockReq, createMockRes } from "@/lib/ai/testUtils";

const getServerSession = vi.fn();
const findUnique = vi.fn();
const requireOpenAI = vi.fn();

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

vi.mock("@/lib/openaiGuard", () => ({
  requireOpenAI: (...args: unknown[]) => requireOpenAI(...args),
}));

vi.mock("@/lib/aiSession", () => ({
  runIfsTurnStream: vi.fn(),
}));

const routes = [
  {
    name: "ifs-session",
    load: () => import("@/pages/api/ai/ifs-session"),
  },
  {
    name: "extract-impressions",
    load: () => import("@/pages/api/ai/extract-impressions"),
  },
  {
    name: "journal-analysis",
    load: () => import("@/pages/api/ai/journal-analysis"),
  },
] as const;

describe("legacy AI routes auth and opt-in", () => {
  beforeEach(() => {
    getServerSession.mockReset();
    findUnique.mockReset();
    requireOpenAI.mockReset();
    requireOpenAI.mockImplementation(() => {
      throw new Error("OpenAI should not be called before auth and opt-in");
    });
  });

  for (const route of routes) {
    it(`${route.name} rejects unauthenticated requests before OpenAI`, async () => {
      getServerSession.mockResolvedValue(null);
      const handler = (await route.load()).default;
      const res = createMockRes();

      await handler(createMockReq({ method: "POST", body: {} }), res);

      expect(res.statusCode).toBe(401);
      expect(res.body).toEqual({ error: "Unauthorized" });
      expect(requireOpenAI).not.toHaveBeenCalled();
    });

    it(`${route.name} allows a logged-in user when aiEnabled is unset`, async () => {
      getServerSession.mockResolvedValue({
        user: { id: "user-1", email: "a@example.com" },
      });
      findUnique.mockResolvedValue({
        preferences: null,
        email: "a@example.com",
      });
      requireOpenAI.mockReturnValue(null);
      const handler = (await route.load()).default;
      const res = createMockRes();

      await handler(createMockReq({ method: "POST", body: {} }), res);

      expect(requireOpenAI).toHaveBeenCalled();
      expect(res.statusCode).not.toBe(401);
      expect(res.statusCode).not.toBe(403);
    });

    it(`${route.name} rejects requests when AI is explicitly turned off`, async () => {
      getServerSession.mockResolvedValue({
        user: { id: "user-1", email: "a@example.com" },
      });
      findUnique.mockResolvedValue({
        preferences: { aiEnabled: false },
        email: "a@example.com",
      });
      const handler = (await route.load()).default;
      const res = createMockRes();

      await handler(createMockReq({ method: "POST", body: {} }), res);

      expect(res.statusCode).toBe(403);
      expect(res.body).toEqual({
        error: "AI features require opt-in",
        code: "AI_OPT_IN_REQUIRED",
      });
      expect(requireOpenAI).not.toHaveBeenCalled();
    });
  }
});
