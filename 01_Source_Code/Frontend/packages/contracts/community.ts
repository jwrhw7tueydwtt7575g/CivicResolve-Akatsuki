import { useEffect, useRef, useState } from "react";
import type { Client } from "./index";

export type Repair = {
  ref: string;
  episode: number;
  category: string;
  state: string;
  at: string;
  department: string;
  previous_policy?: boolean;
  demo_site?: string | null;
  submitted?: boolean;
  issue?: "incomplete" | "recurring";
  id?: string;
};
type Board = {
  policy: string;
  zone: string;
  points?: number;
  limit: number;
  opted?: boolean;
  more?: boolean;
  recognized?: boolean;
  recognition?: string;
  program?: string;
  items?: Repair[];
  history?: {
    ref: string;
    result: "pending" | "confirmed" | "rejected" | "superseded";
    points: number;
  }[];
  leaders?: {
    code: string;
    points: number;
    mine: boolean;
    recognized: boolean;
    program?: string;
  }[];
};
type Evidence = {
  ai_check?: import("./index").PhotoCheck;
  note: string;
  photo: string;
  after?: string;
  location?: "near" | "unavailable";
  model?: string;
};
type Balance = { points: number; confirmed: number };
function latestDecision(c: Client) {
  return c.events
    .filter(
      (event) =>
        event.kind === "community.decision" ||
        event.kind === "community.recognition",
    )
    .at(-1)?.seq;
}
export function useCivicBalance(c: Client, enabled = true) {
  const account =
    enabled && c.auth?.role === "citizen" ? c.auth.account : undefined;
  const [balance, set] = useState<Balance & { account: string }>();
  const decision = account ? latestDecision(c) : undefined;
  useEffect(() => {
    if (!account || !c.online) return;
    let current = true;
    const fetchBalance = () =>
      void c
        .request<Balance>("community/balance")
        .then((b) => {
          if (current) set({ ...b, account });
        })
        .catch(() => {});
    fetchBalance();
    const timer = setInterval(fetchBalance, 60000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [account, c.online, decision, c.catalog?.pack]);
  return balance?.account === account ? balance : undefined;
}

// The local case list is capped. Check the server before offering an action
// on a manually entered tracking reference, including older cases.
export function usePeerReference(c: Client, ref?: string) {
  const account = c.auth?.role === "citizen" ? c.auth.account : undefined;
  const own = !!ref && c.cases.some((ticket) => ticket.ref === ref);
  const key =
    account && ref && !own && c.online
      ? JSON.stringify([account, ref, c.catalog?.pack])
      : undefined;
  const [allowed, allow] = useState<string>();
  useEffect(() => {
    allow(undefined);
    if (!key || !ref) return;
    let current = true;
    void c
      .request<Board>("community?ref=" + encodeURIComponent(ref))
      .then((board) => {
        if (
          current &&
          board.items?.some((item) => item.ref === ref && !item.submitted)
        )
          allow(key);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [key, ref]);
  return !ref || (!!key && key === allowed);
}

export function useCommunity(c: Client, ref = "") {
  const role = c.auth?.role;
  const [data, set] = useState<Board>();
  const [busy, wait] = useState(false);
  const [zone, choose] = useState("");
  const [offset, page] = useState(0);
  const [selected, select] = useState<Repair>();
  const [proof, view] = useState<Evidence>();
  const [note, write] = useState("");
  const [photo, attach] = useState("");
  const [issue, change] = useState<"incomplete" | "recurring">("incomplete");
  const [consent, agree] = useState(false);
  const [feedback, tell] = useState<
    | "submittedCheck"
    | "confirmed"
    | "rejected"
    | "honoured"
    | "mismatch"
    | "distance"
    | "screenFailed"
    | "checkConflict"
    | "checkLimit"
    | "checkError"
    | "noRepair"
    | "checkPhoto"
    | "savedChoice"
  >();
  const zones = [...new Set(c.catalog?.items.map((x) => x.zone))].sort();
  function reset() {
    select(undefined);
    view(undefined);
    write("");
    attach("");
    agree(false);
    change("incomplete");
  }
  async function run(fn: () => Promise<void>, preserveResult = false) {
    if (busy) return;
    wait(true);
    if (!preserveResult) tell(undefined);
    try {
      await fn();
    } catch (e) {
      const status = e instanceof Error && "status" in e ? e.status : 0;
      tell(
        e instanceof Error && e.message === "Describe the repair category"
          ? "mismatch"
          : e instanceof Error && e.message === "Check the repair location"
            ? "distance"
            : status === 422
              ? "screenFailed"
              : status === 409
                ? "checkConflict"
                : status === 429
                  ? "checkLimit"
                  : status === 404
                    ? "noRepair"
                    : "checkError",
      );
    } finally {
      wait(false);
    }
  }
  async function load(area = zone, start = offset) {
    const board = await c.request<Board>(
      "community?zone=" +
        encodeURIComponent(area) +
        "&ref=" +
        encodeURIComponent(ref) +
        "&offset=" +
        start,
    );
    set(board);
    choose(board.zone);
    page(start);
  }
  useEffect(() => {
    reset();
    void run(() => load());
  }, [ref, c.auth?.account]);
  // Keep an open dashboard in sync without interrupting an evidence draft.
  const decision = JSON.stringify([
    c.catalog?.pack,
    role === "citizen" && !ref ? latestDecision(c) : undefined,
  ]);
  const seen = useRef(decision);
  useEffect(() => {
    if (!decision || decision === seen.current || busy || selected || !data)
      return;
    seen.current = decision;
    void run(() => load(), role === "supervisor");
  }, [decision, busy, selected, data]);
  const refresh = (area = zone, start = offset) =>
    run(async () => {
      reset();
      await load(area, start);
    });
  function open(item: Repair) {
    void run(async () => {
      reset();
      if (item.id)
        view(
          await c.request<Evidence>(
            "community/checks/" + encodeURIComponent(item.id),
          ),
        );
      select(item);
    });
  }
  function save(path: string, body: object, message: typeof feedback) {
    void run(async () => {
      await c.request("community/" + path, body);
      reset();
      await load();
      tell(message);
      void c.refresh().catch(() => {});
    });
  }
  const submit = () => {
    if (!selected || !consent) return;
    if (selected.id) return;
    save(
      encodeURIComponent(selected.ref) + "/report",
      { episode: selected.episode, issue, observation: note, photo, consent },
      "submittedCheck",
    );
  };
  function decide(outcome: "confirmed" | "rejected") {
    if (consent && selected?.id)
      save(
        "checks/" + encodeURIComponent(selected.id),
        { outcome, field_checked: true },
        outcome,
      );
  }
  return {
    data,
    role,
    zone,
    zones,
    offset,
    refresh,
    selected,
    open,
    reset,
    proof,
    photo,
    attach,
    issue,
    change,
    note,
    write,
    consent,
    agree,
    busy,
    feedback,
    tell,
    submit,
    decide,
    ready: !busy && consent && !!photo && note.trim().length >= 15,
    enroll: () => save("enroll", { zone, opted: !data?.opted }, "savedChoice"),
    recognize: (code: string) =>
      save("recognize/" + encodeURIComponent(code), {}, "honoured"),
  };
}
