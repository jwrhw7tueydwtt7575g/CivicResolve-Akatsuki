import type { Activity } from "@civic/contracts";

// Only citizen-facing events belong in chat. Case state lives in the timeline.
export function conversationEvents(events: Activity[], chat: string) {
  return events.filter(({ chat: id, kind, payload }) => {
    if (id !== chat) return false;
    switch (kind) {
      case "message":
      case "case.message":
        return !!payload.text?.trim();
      case "message.delta":
        // The structured region card already contains this summary.
        return payload.mode !== "region" && !!payload.text?.trim();
      case "news_items":
        return !!payload.items?.length;
      case "region_status":
        return !!payload.zone;
      case "case.callback_request":
      case "case.callback_shared":
      case "case.callback_revoked":
      case "case.escalated":
      case "evidence":
        return true;
      default:
        return false;
    }
  });
}

export function historyNote(event: Activity, submitted: boolean) {
  if (event.kind === "evidence") return "evidence";
  if (submitted && event.kind === "message.delta") {
    if (event.payload.mode === "saved") return "draftSaved";
    if (event.payload.mode === "confirmation") return "caseSubmitted";
  }
  return null;
}

export function activeUpdates(payload: Activity["payload"]) {
  return (payload.advisories ?? []).filter(
    ({ status }) => status !== "RESOLVED" && status !== "CANCELLED",
  ).length;
}
