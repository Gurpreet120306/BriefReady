import assert from "node:assert/strict";
import test from "node:test";
import { briefReadiness } from "../src/briefReadiness.js";

test("only confirmed scope contributes to readiness", () => {
    const brief = {
        confirmed_requirements: [{ requirement: "Booking page" }],
        missing_decisions: [{ topic: "Launch date" }],
    };
    assert.equal(briefReadiness({}).score, 0);
    assert.equal(briefReadiness({ unclear_wording: [{ quote: "soon" }] }).score, 0);
    assert.equal(briefReadiness(brief).score, 50);
    assert.equal(briefReadiness({ ...brief, unclear_wording: [{ quote: "modern" }] }).score, 33);
    assert.equal(briefReadiness({ ...brief, missing_decisions: [] }).score, 100);
});

test("a remaining open decision prevents a score of 100", () => {
    assert.equal(briefReadiness({
        confirmed_requirements: Array.from({ length: 200 }, (_, index) => ({ requirement: `Item ${index}` })),
        missing_decisions: [{ topic: "Launch date" }],
    }).score, 99);
});
