import test from "node:test";
import assert from "node:assert/strict";
import {evidence,copyBrief,openQuestions,pending} from "../src/briefEvidence.js";

test("vague and minimal input keep unknown fields open",()=>{
    for(const request of ["Build a modern website quickly.","I need an app."]){
        const f=evidence({},request);
        assert.equal(f.meta.launch,pending);
        assert.equal(f.meta.budget,"To be agreed");
        assert.equal(f.meta.client,pending);
        assert.equal(f.meta.version,"v1.0 — Draft");
        assert.deepEqual(f.deliverables,[]);
    }
});
test("source-backed scope, exclusions, deadline and cap",()=>{
    const request="Build exactly two pages for Cedar Bakery: Home and Menu. We will provide all text and photos. Launch by 15 March 2027. No online ordering or payments. Maybe add a booking form later, but exclude it from this launch. Budget capped at ₹30,000.";
    const brief={title:"Cedar Bakery",version:3,deliverables:["Home","Menu","payments","booking form","invented"].map(title=>({title,status:"confirmed",source_quote:title})),
        confirmed_requirements:[{requirement:"Client supplies content",source_quote:"We will provide all text and photos."}]};
    const facts=evidence(brief,request,[],"Latest edit");
    assert.equal(facts.meta.launch,"Launch by 15 March 2027.");
    assert.equal(facts.meta.budget,"Budget capped at ₹30,000.");
    assert.deepEqual(facts.deliverables,["Home","Menu"]);
    assert.equal(facts.negatives.length,2);
    assert.match(copyBrief(brief,facts),/Client supplies content/);
    assert.match(copyBrief(brief,facts),/Latest edit/);
});
test("conflicting timing remains unresolved and recorded questions survive",()=>{
    const request="Build a single-page website with five separate pages. We need it within two weeks, but the deadline is undecided.";
    const facts=evidence({client_questions:[{question:"How many pages?"},{question:"Which deadline applies?"}]},request);
    assert.equal(facts.meta.launch,pending);
    assert.equal(facts.open.length,2);
});
test("exclude answered and duplicate questions and classify literal evidence",()=>{
    const pairs=[{question:"Which color?",answer:"Blue"}];
    assert.equal(openQuestions(["Which color?","Who supplies text?","WHO supplies text!"].map(question=>({question})),pairs).length,1);
    const facts=evidence({},"Create a website.",pairs,"Use responsive layouts.","Owner",true);
    assert.equal(facts.trace("Blue")[0],"User-confirmed clarification");
    assert.equal(facts.trace("Use responsive layouts.")[0],"User-edited requirement");
    assert.equal(facts.trace("Invented")[0],"Pending confirmation");
});
