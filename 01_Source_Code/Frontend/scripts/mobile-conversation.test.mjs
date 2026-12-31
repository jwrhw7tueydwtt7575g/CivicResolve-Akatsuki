import assert from "node:assert/strict";
import test from "node:test";
import {
  activeUpdates,
  conversationEvents,
  historyNote,
} from "../apps/mobile/conversation.ts";

const event = (kind, payload = {}) => ({ chat: "current", kind, payload });

test("history keeps chat in order and excludes internal and unrelated events", () => {
  const citizen = event("message", { text: "Streetlight problem" });
  const bot = event("message.delta", { text: "Which area?" });
  const officer = event("case.message", {
    sender: "officer",
    text: "Checking now",
  });
  const internal = [
    "draft",
    "node.started",
    "node.completed",
    "status",
    "confirmation",
    "work_order",
    "mock_ack",
    "eta",
    "future.event",
  ].map((kind) =>
    event(kind, { text: "internal", state: "ASSIGNED", id: "private-id" }),
  );
  const events = [
    citizen,
    ...internal,
    bot,
    { ...officer, chat: "other" },
    event("message.delta", { text: " " }),
    officer,
  ];
  assert.deepEqual(conversationEvents(events, "current"), [
    citizen,
    bot,
    officer,
  ]);
});

test("draft instructions change to milestones only after submission", () => {
  const saved = event("message.delta", {
    mode: "saved",
    text: "Confirm to submit",
  });
  assert.equal(historyNote(saved, false), null);
  assert.equal(historyNote(saved, true), "draftSaved");
  assert.equal(
    historyNote(event("message.delta", { mode: "confirmation" }), true),
    "caseSubmitted",
  );
  assert.equal(
    historyNote(event("evidence", { id: "private-id" }), false),
    "evidence",
  );
});

test("area summary appears once and excludes cancelled and resolved updates from active count", () => {
  const area = event("region_status", {
    zone: "Kinwat",
    advisories: ["ACTIVE", "RESOLVED", "CANCELLED"].map((status) => ({
      status,
    })),
  });
  const duplicate = event("message.delta", {
    mode: "region",
    text: "0 aggregated area cluster(s) (k>=3)",
  });
  assert.deepEqual(conversationEvents([area, duplicate], "current"), [area]);
  assert.equal(activeUpdates(area.payload), 1);
  assert.equal(activeUpdates({}), 0);
});

test("mobile keeps populated news cards for the current conversation", () => {
  const news = event("news_items", { items: [{ id: "bulletin" }] });
  assert.deepEqual(
    conversationEvents(
      [news, event("news_items", { items: [] }), { ...news, chat: "other" }],
      "current",
    ),
    [news],
  );
});
