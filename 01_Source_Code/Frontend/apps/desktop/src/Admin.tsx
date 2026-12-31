import {
  useCaseTransfer,
  type AdminWorkspace,
  type Client,
  type Ticket,
} from "@civic/contracts";
import {
  adminDirectory,
  categoryText,
  departmentText,
  roleName,
  journey as j,
  zoneText,
  labels,
  type Locale,
} from "@civic/design";
import {
  Users,
  ChevronRight,
  Droplets,
  Building2,
  Route,
  Trash2,
  Zap,
} from "lucide-react";

type Props = { board: AdminWorkspace; lang: Locale };
const icons: Record<string, typeof Building2> = {
  D001: Route,
  D002: Droplets,
  utilities: Droplets,
  D003: Trash2,
  D005: Zap,
};
export function AdminSummary({ board, lang }: Props) {
  const { data, dept, zone, role, enter } = board;
  const error = board.failed && (
    <div role="alert">
      {j(lang, "failedAdmin")}{" "}
      <button onClick={board.retry}>{labels[lang][25]}</button>
    </div>
  );
  if (!data) return <div role="status">{error || j(lang, "loadAdmin")}</div>;
  const { cards, staff, groups, canInspect } = adminDirectory(
    data,
    dept,
    zone,
    role,
    lang,
  );
  const totals = [
    [j(lang, "allDepartments"), cards.length, "open"],
    [j(lang, "allAreas"), data.zones.length, "areas"],
    [j(lang, "activeUpdates"), data.advisories.active, "waiting"],
    [j(lang, "closedCases"), data.totals.closed, "closed"],
    [j(lang, "protectedPrivate"), data.totals.restricted_open, "private"],
  ];
  return (
    <section className="adminOverview" aria-label={j(lang, "adminOverview")}>
      {error}
      <div className="adminHead">
        <div>
          <h2>{j(lang, "adminOperations")}</h2>
          <small className="muted">
            {j(lang, "adminOverview")} · {data.totals.cases}{" "}
            {j(lang, "reports")}
          </small>
        </div>
        <div className="adminFilters">
          <label>
            {j(lang, "departmentFilter")}
            <select
              aria-label={j(lang, "departmentFilter")}
              value={dept}
              onChange={(e) => enter(e.target.value)}
            >
              <option value="">{j(lang, "allDepartments")}</option>
              {cards.map((card) => (
                <option key={card.code} value={card.code}>
                  {card.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            {j(lang, "areaFilter")}
            <select
              aria-label={j(lang, "areaFilter")}
              value={zone}
              onChange={(e) => enter(dept, e.target.value)}
            >
              <option value="">{j(lang, "allAreas")}</option>
              {data.zones
                .filter(
                  (z) =>
                    !dept ||
                    data.departments.some(
                      (d) => d.code === dept && d.zone === z,
                    ),
                )
                .map((z) => (
                  <option key={z} value={z}>
                    {zoneText(z, lang)}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </div>
      {!dept && !zone && (
        <div className="adminKpiGrid">
          {totals.map(([label, value, tone]) =>
            tone === "open" ? (
              <button
                key={tone}
                className="adminKpi expandDepartments"
                aria-expanded={board.expanded}
                onClick={board.toggleCards}
              >
                <span>
                  {j(lang, board.expanded ? "collapseDepts" : "expandDepts")}
                </span>
                <strong>{value}</strong>
              </button>
            ) : (
              <div key={tone} className={"adminKpi " + tone}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ),
          )}
        </div>
      )}
      {!dept ? (
        <div
          className={board.expanded ? "deptStrip expanded" : "deptStrip"}
          role="group"
          aria-label={j(lang, "allDepartments")}
        >
          {cards.map(({ code, title, count }) => {
            const Icon = icons[code] ?? Building2;
            return (
              <button
                className="deptTile"
                key={code}
                onClick={() => enter(code)}
              >
                <Icon aria-hidden />
                <span>
                  <b>{title}</b>
                  <small>
                    {count} · {j(lang, "openCases")}
                  </small>
                </span>
                <ChevronRight aria-hidden />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="row wrap">
          <button className="chip" onClick={() => enter("")}>
            {j(lang, "allDepartments")}
          </button>
          <strong>{departmentText(dept, lang)}</strong>
          <span className="muted">
            {cards.find((d) => d.code === dept)?.count ?? 0} ·{" "}
            {j(lang, "openCases")}
          </span>
        </div>
      )}
      {board.notice && (
        <div role="status">
          {board.notice.ref} · {j(lang, "transferred")} ·{" "}
          {departmentText(board.notice.dept, lang)}
        </div>
      )}
      <div className="adminGroups">
        {groups.map((g) => (
          <button
            key={g.key}
            aria-pressed={role === g.key}
            onClick={() =>
              role === g.key ? board.toggleTeam() : board.selectRole(g.key)
            }
          >
            {g.title} <b>{g.count}</b>
          </button>
        ))}
      </div>
      <details className="adminTeam" open={board.teamOpen}>
        <summary
          onClick={(e) => {
            e.preventDefault();
            board.toggleTeam();
          }}
        >
          <Users size={16} /> {j(lang, "team")} · {staff.length}
        </summary>
        <small>{j(lang, "staffScope")}</small>
        <div className="adminStaffGrid">
          {!staff.length && <p>{j(lang, "noStaff")}</p>}
          {staff.map((p) => (
            <button
              key={p.account}
              className="adminStaffRow"
              disabled={!canInspect(p)}
              onClick={() => enter(p.dept ?? "", p.zone ?? zone)}
            >
              <strong>{p.account}</strong>
              <span>{roleName(p.role, lang)}</span>
              <small>
                {p.dept
                  ? departmentText(p.dept, lang)
                  : j(lang, "allDepartments")}{" "}
                · {p.zone ? zoneText(p.zone, lang) : j(lang, "allAreas")}
              </small>
              {p.dept && !canInspect(p) && (
                <small>{j(lang, "noPublicQueue")}</small>
              )}
              {canInspect(p) && (
                <b>
                  {p.open_cases} · {j(lang, "openCases")}
                </b>
              )}
            </button>
          ))}
        </div>
      </details>
    </section>
  );
}

export function TransferPanel({
  board,
  lang,
  c,
  r,
}: Props & { c: Client; r: Ticket }) {
  if (
    !board.data ||
    board.failed ||
    r.restricted ||
    ["CLOSED", "RESOLVED"].includes(r.state)
  )
    return null;
  return (
    <TransferForm
      key={r.ref + r.version}
      board={board}
      data={board.data}
      lang={lang}
      c={c}
      r={r}
    />
  );
}
function TransferForm({
  board,
  lang,
  c,
  r,
  data,
}: Props & {
  c: Client;
  r: Ticket;
  data: NonNullable<AdminWorkspace["data"]>;
}) {
  const m = useCaseTransfer(c, r, data, (code) => board.sent(r.ref, code));
  return (
    <details className="transfer">
      <summary>
        {j(lang, "routing")} · {departmentText(r.department ?? "", lang)}
      </summary>
      {r.route_hint && (
        <button className="routeHint" onClick={m.useHint}>
          {j(lang, "useSuggestion")} ·{" "}
          {departmentText(r.route_hint.department, lang)} ·{" "}
          {categoryText(r.route_hint.category, lang)}
        </button>
      )}
      <label>
        {j(lang, "destination")}
        <select
          value={m.department}
          onChange={(e) => m.setDepartment(e.target.value)}
        >
          <option value="">—</option>
          {m.routes.map((d) => (
            <option key={d.code} value={d.code}>
              {departmentText(d.code, lang)} · {d.code}
            </option>
          ))}
        </select>
      </label>
      {m.department && (
        <>
          <label>
            {labels[lang][6]}
            <select
              value={m.category}
              onChange={(e) => m.setCategory(e.target.value)}
            >
              <option value="">—</option>
              {m.categories.map((code) => (
                <option key={code} value={code}>
                  {categoryText(code, lang)}
                </option>
              ))}
            </select>
          </label>
          <p>
            {zoneText(r.zone, lang)} ·{" "}
            {m.team
              .map((p) => roleName(p.role, lang) + " · " + p.account)
              .join(", ") || j(lang, "noCoverage")}
          </p>
          {m.category && (
            <>
              <strong>
                {categoryText(m.category, lang)} ·{" "}
                {departmentText(m.department, lang)}
              </strong>
              <p>{j(lang, "transferNote")}</p>
              <button
                className="primary"
                disabled={!m.valid}
                onClick={m.submit}
              >
                {j(lang, "transferCase")}
              </button>
            </>
          )}
        </>
      )}
    </details>
  );
}
