import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThesisAlerts } from "./thesis-alerts";

// A guard for the dashboard: the position and thesis queries read the clock (the Supabase
// client's token-expiry check), so connection() must come first (#35, #53).

const fake = vi.hoisted(() => ({ order: [] as string[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  connection: vi.fn(async () => {
    fake.order.push("connection");
  }),
}));
vi.mock("@/lib/db/positions", () => ({
  listMyPositions: vi.fn(async () => {
    fake.order.push("listMyPositions");
    return [];
  }),
}));
vi.mock("@/lib/db/theses", () => ({
  listMyTheses: vi.fn(async () => {
    fake.order.push("listMyTheses");
    return [];
  }),
}));
vi.mock("./thesis-alert-notice", () => ({ ThesisAlertNotice: () => null }));

beforeEach(() => {
  fake.order.length = 0;
});

describe("ThesisAlerts", () => {
  it("renders at request time (connection) before it reads positions or theses", async () => {
    await ThesisAlerts();

    expect(fake.order[0]).toBe("connection");
    expect(fake.order).toEqual(expect.arrayContaining(["listMyPositions", "listMyTheses"]));
  });
});
