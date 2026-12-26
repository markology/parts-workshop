import type { NextApiRequest, NextApiResponse } from "next";

export function createMockReq(
  overrides: Partial<NextApiRequest> = {}
): NextApiRequest {
  return {
    method: "POST",
    body: {},
    query: {},
    headers: {},
    ...overrides,
  } as NextApiRequest;
}

export function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
    setHeader(key: string, value: string) {
      this.headers[key] = value;
      return this;
    },
    write() {
      return true;
    },
  };
  return res as typeof res & NextApiResponse;
}
