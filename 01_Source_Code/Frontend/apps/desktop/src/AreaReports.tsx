import {
  useReports,
  useReportForm,
  reportLabels,
  type FormProps,
  type Locale,
  type Client,
} from "@civic/contracts";
export function AreaReports({
  c,
  zone,
  lang,
  selectZone,
}: {
  c: Client;
  zone: string;
  lang: Locale;
  selectZone: (zone: string) => void;
}) {
  const { area, areas, assigned, all, setAll, recent, historyError, sent } =
      useReports(c, zone),
    k = reportLabels(lang);
  return (
    <div className="areaReports">
      <div className="row wrap" role="group" aria-label={k.scope}>
        <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>
          {k.recurring}
        </button>
        <button type="button" aria-pressed={all} onClick={() => setAll(true)}>
          {k.all}
        </button>
      </div>
      <select
        aria-label={k.area}
        value={area}
        disabled={!!assigned}
        onChange={(e) => selectZone(e.target.value)}
      >
        <option value="">{k.choose}</option>
        {areas.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <ReportForm
        key={area + all}
        c={c}
        area={area}
        all={all}
        lang={lang}
        sent={sent}
      />
      {historyError && <small>{k.historyError}</small>}
      {!!recent.length && (
        <div className="reportHistory">
          <strong>{k.recent}</strong>
          {recent.map((r) => (
            <div key={r.report_id}>
              <small>
                {r.zone} · {r.created?.slice(0, 10)} ·{" "}
                {r.departments.join(", ")} · {r.total_cases} {k.cases}
                {r.simulated ? " · " + k.simulated : ""}
              </small>
              <p>{r.summary}</p>
              <small>
                {k.source[r.source]} · {k.note}
              </small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ReportForm(props: FormProps) {
  const { area } = props;
  const { k, report, summary, edit, busy, error, changed, run } = useReportForm(
    props,
    () => crypto.randomUUID(),
  );
  return (
    <>
      <button type="button" disabled={busy} onClick={() => run()}>
        {k.preview}
      </button>
      {busy && <small role="status">{k.busy}</small>}
      {error && <small role="alert">{error}</small>}
      {report && (
        <section className="signalBox reportPreview">
          <div className="row wrap">
            <strong>
              {area} · {report.total_cases} {k.cases}
            </strong>
            {report.simulated && (
              <span className="signalChip">{k.simulated}</span>
            )}
          </div>
          <small>
            {report.date_range.map((t) => t.slice(0, 10)).join(" – ")} ·{" "}
            {report.recurring_count} {k.avg} {report.avg_impact_score ?? "—"}
          </small>
          <div className="row wrap">
            {report.departments.map((d) => (
              <span key={d} className="signalChip">
                {d}
              </span>
            ))}
          </div>
          <label>
            {changed ? k.source.manual : k.source[report.source]} · {k.private}
            <textarea
              aria-label={k.summary}
              rows={4}
              maxLength={750}
              value={summary}
              disabled={busy || !!report.dispatch}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <small>{k.note}</small>
          {report.dispatch ? (
            <div className="row wrap reportDispatch" role="status">
              {report.dispatch.map((d) => (
                <span className="signalChip" key={d.dept}>
                  {d.dept} ·{" "}
                  {d.in_app_sent
                    ? k.sent + " (" + d.recipient_count + ")"
                    : k.none}
                </span>
              ))}
            </div>
          ) : !report.total_cases ? (
            <small>{k.empty}</small>
          ) : changed ? (
            <button
              disabled={busy || !summary.trim()}
              onClick={() => run(false, true)}
            >
              {k.edit}
            </button>
          ) : (
            <button
              className="primary"
              disabled={busy}
              onClick={() => run(true)}
            >
              {k.send(report.departments.length)}
            </button>
          )}
        </section>
      )}
    </>
  );
}
