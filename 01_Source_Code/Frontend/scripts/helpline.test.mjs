import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import {
  initialCall,
  answer,
  question,
  readback,
  spokenPrompt,
  keyLabels,
  keypadMode,
  keypadHint,
  helplineBadge,
  summaryActionLabels,
  summarySpokenPrompt,
  submittedSpokenPrompt,
  trackSpokenPrompt,
} from "../apps/mobile/helpline.ts";

// Resolve the design package's extensionless Metro import under Node.
const hook = registerHooks({
  resolve(id, ctx, next) {
    return next(id === "./outlines" ? "./outlines.ts" : id, ctx);
  },
});
const { nandedTalukas: towns } =
  await import("../packages/design/nandedMap.ts");
hook.deregister();

function choose(indices) {
  let state = initialCall("en");
  for (const index of indices) {
    const { chips } = question(state);
    assert.ok(chips.length >= 2 && chips.length <= 3);
    const next = answer(state, chips[index], towns);
    assert.ok(next && next !== "review", state.step);
    state = next;
  }
  return state;
}

test("Marathi assisted call reads back all fields and requires an explicit yes", () => {
  const state = choose([1, 1, 1, 0, 0, 0, 0, 1, 0]);
  assert.equal(state.step, "summary");
  assert.equal(state.role, "anganwadi");
  const summary = readback(state, "नांदेड");
  for (const field of [
    "आशा",
    "अंगणवाडी",
    "पाणी",
    "बाजार चौक",
    "नांदेड",
    "5 लोक",
    "तातडीचे",
  ])
    assert.ok(summary.includes(field));
  assert.equal(answer(state, "नाही", towns).step, "problem");
  assert.equal(answer(state, "कदाचित", towns), undefined);
  assert.equal(answer(state, "होय।", towns), "review");
});

test("self-service skips helper questions in all languages and accepts all 16 talukas", () => {
  assert.equal(towns.length, 16);
  for (const index of [0, 1, 2]) {
    const state = choose([index, 0, 0]);
    assert.equal(state.step, "zone");
    assert.equal(state.role, undefined);
    for (const town of towns)
      assert.equal(
        answer(state, town.names[state.lang], towns)?.zone,
        town.zone,
      );
    for (const invalid of ["Pune", "Kinwat Nanded"])
      assert.equal(answer(state, invalid, towns), undefined);
    assert.equal(choose([index, 0, 0, 0, 0, 2, 1]).urgency, "normal");
  }
  assert.equal(answer(initialCall("en"), "२", towns).lang, "mr");
  assert.equal(answer(choose([1, 1, 2]), "आशा पाटील", towns), undefined);
});

test("spoken prompts and keypad labels guide 1, 2, 3 dialing across steps", () => {
  const s0 = initialCall("en");
  assert.equal(keypadMode(s0), "choice");
  assert.deepEqual(keyLabels(s0), { 1: "English", 2: "मराठी", 3: "हिंदी" });
  assert.match(
    spokenPrompt(s0),
    /Press 1 for English, 2 for मराठी, 3 for हिंदी/,
  );

  const sWho = answer(s0, "1", towns);
  assert.equal(keypadMode(sWho), "choice");
  assert.deepEqual(keyLabels(sWho), { 1: "Myself", 2: "Someone else" });
  assert.match(
    spokenPrompt(sWho),
    /Press 1 for Myself, Press 2 for Someone else/,
  );

  const sRole = answer(sWho, "2", towns);
  assert.equal(keypadMode(sRole), "choice");
  assert.equal(Object.keys(keyLabels(sRole)).length, 3);
  assert.match(spokenPrompt(sRole), /Press 1 for Volunteer/);

  const sProb = answer(sWho, "1", towns);
  assert.equal(keypadMode(sProb), "example");
  assert.deepEqual(keyLabels(sProb), {
    1: "No water supply",
    2: "Streetlight not working",
    3: "Pothole in the road",
  });
  assert.match(spokenPrompt(sProb), /Press 1 for No water supply/);
  assert.match(keypadHint(sProb), /1–3/);

  const sZone = answer(sProb, keyLabels(sProb)["1"], towns);
  assert.equal(keypadMode(sZone), "example");
  assert.equal(keyLabels(sZone)["2"], "Bhokar");

  const sLoc = answer(sZone, keyLabels(sZone)["2"], towns);
  assert.equal(keypadMode(sLoc), "example");

  const sAff = answer(sLoc, keyLabels(sLoc)["1"], towns);
  assert.equal(keypadMode(sAff), "number");
  assert.deepEqual(keyLabels(sAff), {});
  assert.match(spokenPrompt(sAff), /hash/);

  const sMrWho = answer(s0, "2", towns);
  assert.match(spokenPrompt(sMrWho), /१ दाबा/);

  assert.equal(helplineBadge("en"), "Helpline");
  assert.deepEqual(summaryActionLabels("en"), {
    1: "Submit now",
    2: "Review draft",
    3: "Edit problem",
  });
  assert.match(
    summarySpokenPrompt(s0, "Water leak"),
    /Press 1 to submit now, Press 2 to review the draft, Press 3 to edit/,
  );
  assert.match(
    submittedSpokenPrompt("en", "CR-ABCDEF1234567890", "Submitted"),
    /submitted.*Press 1 to track in history/i,
  );
  assert.match(trackSpokenPrompt("en", []), /no submitted complaints/i);
  assert.match(
    trackSpokenPrompt("en", [
      { ref: "CR-1234567890ABCDEF", stateText: "Submitted", zoneText: "Mahur" },
    ]),
    /Press 1 for CDEF, Submitted in Mahur/,
  );
});
