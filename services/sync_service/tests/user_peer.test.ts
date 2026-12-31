import { Miniflare } from "miniflare";
import { test, describe, beforeAll, expect } from "vitest";
import { createTestUser, getTokenForDocument, setupMiniflare } from "./utils";

let mf: Miniflare;

beforeAll(async () => {
  mf = await setupMiniflare();
});

describe("user to peer ID association tests", () => {
  test("requires document access before returning a peer mapping", async () => {
    const wsA = await createTestUser(mf, "test");

    await new Promise((resolve) => setTimeout(resolve, 1000));

    const token = getTokenForDocument("test", "test-user", "view");
    const url = `http://localhost:8787/document/test/peer/${wsA.doc.peerId}`;

    const unauthorized = await mf.dispatchFetch(url);
    expect(unauthorized.status).toBe(401);

    const crossDocument = await mf.dispatchFetch(url, {
      headers: {
        Authorization: `Bearer ${getTokenForDocument("other", "test-user", "view")}`,
      },
    });
    expect(crossDocument.status).toBe(401);

    const response = await mf.dispatchFetch(url, {
      headers: {
        Authorization: "Bearer " + token,
      },
    });

    expect(response.status).toBe(200);
    const json = (await response.json()) as { peer_id: string; user_id: string };
    expect(json.peer_id).toBe(wsA.doc.peerIdStr);
    expect(json.user_id).toBe("test-user");
  });
});
