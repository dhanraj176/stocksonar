import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThesisSection } from "./thesis-section";

// Cache Components rejects a clock read while prerendering. requireUser() is "use cache: private",
// so it doesn't make the section dynamic; the thesis query reads the clock (the Supabase client's
// token-expiry check). connection() must come before it, as in #35 and #53.

const fake = vi.hoisted(() => ({ order: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  connection: vi.fn(async () => {
    fake.order.push("connection");
  }),
}));
vi.mock("@/lib/db/current-user", () => ({
  requireUser: vi.fn(async () => {
    fake.order.push("requireUser");
    return { id: "user-a", email: null };
  }),
}));
vi.mock("@/lib/db/theses", () => ({
  getMyThesis: vi.fn(async () => {
    fake.order.push("getMyThesis");
    return null;
  }),
}));
vi.mock("./thesis-card", () => ({ ThesisCard: () => null }));

beforeEach(() => {
  fake.order.length = 0;
});

describe("ThesisSection", () => {
  it("renders at request time (connection) before it reads the thesis", async () => {
    await ThesisSection({ ticker: "AAPL" });

    expect(fake.order[0]).toBe("connection");
    expect(fake.order).toContain("getMyThesis");
  });
});
