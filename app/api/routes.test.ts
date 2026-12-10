import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetRateLimits } from "@/lib/rateLimit";

vi.mock("server-only", () => ({}));

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";
const MATCH_ID = "44444444-4444-4444-8444-444444444444";

const mockAuthGetUser = vi.fn();
const mockCookieSingle = vi.fn();
const mockAdminQueryResult = vi.fn();

vi.mock("@/lib/supabase/server", () => {
  function createQueryChain(resolver: () => Promise<unknown>) {
    const chain: Record<string, unknown> = {
      select: () => chain,
      update: () => chain,
      insert: () => Promise.resolve({ data: null, error: null }),
      upsert: () => chain,
      eq: () => chain,
      in: () => chain,
      order: () => chain,
      maybeSingle: () => resolver(),
      single: () => resolver(),
    };
    return chain;
  }

  return {
    createClient: vi.fn(async () => ({
      auth: { getUser: mockAuthGetUser },
      from: () => createQueryChain(mockCookieSingle),
    })),
    createAdminClient: vi.fn(() => ({
      from: () => createQueryChain(mockAdminQueryResult),
      storage: {
        from: () => ({
          list: vi.fn(async () => ({ data: [], error: null })),
          download: vi.fn(async () => ({ data: null, error: null })),
        }),
      },
      rpc: vi.fn(async () => ({ data: [], error: null })),
    })),
  };
});

vi.mock("@/lib/gemini", () => ({
  GEMINI_EMBEDDING_DIMENSIONS: 768,
  getGeminiClient: vi.fn(),
  getGeminiVisionModel: vi.fn(() => "gemini-test-flash"),
  getGeminiEmbeddingModel: vi.fn(() => "gemini-test-embedding"),
  embedText: vi.fn(async () => Array(768).fill(0)),
}));

import { POST as intakePost } from "@/app/api/agents/intake/route";
import { POST as finalizePost } from "@/app/api/agents/intake/finalize/route";
import { POST as matchingPost } from "@/app/api/agents/matching/route";
import { POST as respondPost } from "@/app/api/matches/[id]/respond/route";
import { GET as handoverSuggestGet } from "@/app/api/agents/handover/suggest/route";
import { POST as handoverConfirmPost } from "@/app/api/agents/handover/confirm/route";
import { POST as adminResolvePost } from "@/app/api/admin/items/[id]/resolve/route";

describe("API route security & validation", () => {
  beforeEach(() => {
    resetRateLimits();
    vi.clearAllMocks();
  });

  it("returns 401 for unauthenticated requests across protected routes", async () => {
    mockAuthGetUser.mockResolvedValue({
      data: { user: null },
      error: null,
    });

    const r1 = await intakePost(
      new Request("http://localhost/api/agents/intake", {
        method: "POST",
        body: JSON.stringify({ itemId: ITEM_ID }),
      })
    );
    expect(r1.status).toBe(401);

    const r2 = await matchingPost(
      new Request("http://localhost/api/agents/matching", {
        method: "POST",
        body: JSON.stringify({ itemId: ITEM_ID }),
      })
    );
    expect(r2.status).toBe(401);

    const r3 = await handoverSuggestGet(
      new Request(
        `http://localhost/api/agents/handover/suggest?matchId=${MATCH_ID}`
      )
    );
    expect(r3.status).toBe(401);

    const r4 = await handoverConfirmPost(
      new Request("http://localhost/api/agents/handover/confirm", {
        method: "POST",
        body: JSON.stringify({ code: "ABCD1234EFGH" }),
      })
    );
    expect(r4.status).toBe(401);

    const r5 = await adminResolvePost(
      new Request(`http://localhost/api/admin/items/${ITEM_ID}/resolve`, {
        method: "POST",
        body: JSON.stringify({ action: "requeue" }),
      }),
      { params: Promise.resolve({ id: ITEM_ID }) }
    );
    expect(r5.status).toBe(401);
  });

  it("returns 400 on invalid payloads", async () => {
    mockAuthGetUser.mockResolvedValue({
      data: { user: { id: USER_A } },
      error: null,
    });
    mockCookieSingle.mockResolvedValue({
      data: { role: "admin" },
      error: null,
    });

    const badIntake = await intakePost(
      new Request("http://localhost/api/agents/intake", {
        method: "POST",
        body: JSON.stringify({ itemId: "not-a-uuid" }),
      })
    );
    expect(badIntake.status).toBe(400);
    const badJson = (await badIntake.json()) as {
      error: { code: string; message: string };
    };
    expect(badJson.error.code).toBe("VALIDATION_ERROR");

    const badRespond = await respondPost(
      new Request(`http://localhost/api/matches/${MATCH_ID}/respond`, {
        method: "POST",
        body: JSON.stringify({ action: "steal" }),
      }),
      { params: Promise.resolve({ id: MATCH_ID }) }
    );
    expect(badRespond.status).toBe(400);

    const badAdmin = await adminResolvePost(
      new Request(`http://localhost/api/admin/items/${ITEM_ID}/resolve`, {
        method: "POST",
        body: JSON.stringify({ action: "delete_all" }),
      }),
      { params: Promise.resolve({ id: ITEM_ID }) }
    );
    expect(badAdmin.status).toBe(400);
  });

  it("returns 403/404 for wrong-owner or non-admin requests and never leaks secrets", async () => {
    mockAuthGetUser.mockResolvedValue({
      data: { user: { id: USER_B } },
      error: null,
    });

    // Item belongs to USER_A, caller is USER_B
    mockAdminQueryResult.mockResolvedValue({
      data: { id: ITEM_ID, user_id: USER_A, status: "reported" },
      error: null,
    });

    const wrongIntake = await intakePost(
      new Request("http://localhost/api/agents/intake", {
        method: "POST",
        body: JSON.stringify({ itemId: ITEM_ID }),
      })
    );
    expect(wrongIntake.status).toBe(403);
    const wrongText = await wrongIntake.text();
    expect(wrongText).not.toContain("hidden_details");
    expect(wrongText).not.toContain("token_hash");
    expect(wrongText).not.toContain("private-images");

    const wrongFinalize = await finalizePost(
      new Request("http://localhost/api/agents/intake/finalize", {
        method: "POST",
        body: JSON.stringify({
          itemId: ITEM_ID,
          path: `${USER_A}/${ITEM_ID}.jpg`,
        }),
      })
    );
    expect(wrongFinalize.status).toBe(403);

    const wrongMatching = await matchingPost(
      new Request("http://localhost/api/agents/matching", {
        method: "POST",
        body: JSON.stringify({ itemId: ITEM_ID }),
      })
    );
    expect(wrongMatching.status).toBe(403);

    // Non-admin caller hitting admin resolve
    mockCookieSingle.mockResolvedValue({
      data: { role: "user" },
      error: null,
    });
    const nonAdmin = await adminResolvePost(
      new Request(`http://localhost/api/admin/items/${ITEM_ID}/resolve`, {
        method: "POST",
        body: JSON.stringify({ action: "requeue" }),
      }),
      { params: Promise.resolve({ id: ITEM_ID }) }
    );
    expect(nonAdmin.status).toBe(403);

    // Missing item returns 404
    mockAdminQueryResult.mockResolvedValue({ data: null, error: null });
    const missingItem = await intakePost(
      new Request("http://localhost/api/agents/intake", {
        method: "POST",
        body: JSON.stringify({ itemId: ITEM_ID }),
      })
    );
    expect(missingItem.status).toBe(404);
  });
});
