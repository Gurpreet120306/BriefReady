import assert from "node:assert/strict";
import test from "node:test";
import { loadWorkspaceBrief, prepareWorkspaceBrief } from "../src/briefApi.js";

test("opening a hovered brief reuses its request once", async (t) => {
    const brief = { id: "one", title: "Example brief" };
    const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(brief));

    prepareWorkspaceBrief("account-a", brief.id);
    prepareWorkspaceBrief("account-a", brief.id);
    assert.deepEqual(await loadWorkspaceBrief("account-a", brief.id), brief);
    assert.equal(fetch.mock.callCount(), 1);
    assert.equal(fetch.mock.calls[0].arguments[1].cache, "no-store");
    await loadWorkspaceBrief("account-a", brief.id);
    assert.equal(fetch.mock.callCount(), 2);
});

test("a just-generated brief is used only by the same account", async (t) => {
    const generated = { id: "two", title: "Just generated" };
    const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ detail: "Brief not found." }, { status: 404 }));

    prepareWorkspaceBrief("account-a", generated.id, generated);
    await assert.rejects(loadWorkspaceBrief("account-b", generated.id), /Brief not found/);
    assert.deepEqual(await loadWorkspaceBrief("account-a", generated.id), generated);
    assert.equal(fetch.mock.callCount(), 1);
});

test("a failed speculative load retries on open", async (t) => {
    const brief = { id: "three", title: "Retry brief" };
    let failed = false;
    const fetch = t.mock.method(globalThis, "fetch", async () => {
        if (!failed) {
            failed = true;
            throw new Error("Network unavailable");
        }
        return Response.json(brief);
    });

    prepareWorkspaceBrief("account-a", brief.id);
    assert.deepEqual(await loadWorkspaceBrief("account-a", brief.id), brief);
    assert.equal(fetch.mock.callCount(), 2);
});
