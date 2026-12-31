import { randomUUID } from "expo-crypto";
import { MobileImpact, MobileScan } from "./Signals";
import {
  signalLabels,
  useReports,
  useReportForm,
  reportLabels,
  type FormProps,
} from "@civic/contracts";
import { CivicMap } from "./CivicMap";
import { hotspotPins } from "@civic/contracts";
import { useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
} from "react-native";
import {
  words,
  labels,
  roles,
  questions,
  promptFor,
  useLab,
  inspectionHint,
  labCase,
  type Answers,
  type Client,
  type Locale,
  type Ticket,
  type Draft,
} from "@civic/contracts";
type Props = { c: Client; lang: Locale };
const s = StyleSheet.create({
  panel: {
    backgroundColor: "#f3f8f7",
    padding: 12,
    gap: 8,
    borderRadius: 16,
    marginVertical: 8,
  },
  text: { color: "#19383c", fontSize: 16 },
  button: {
    backgroundColor: "#00635c",
    padding: 12,
    minHeight: 44,
    borderRadius: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: "#526766",
    padding: 12,
    color: "#19383c",
    borderRadius: 10,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
function Action({ name, click }: { name: string; click: () => void }) {
  return (
    <Pressable accessibilityRole="button" style={s.button} onPress={click}>
      <Text style={{ color: "white", fontWeight: "600" }}>{name}</Text>
    </Pressable>
  );
}
function Fields({
  c,
  lang,
  d,
  values,
  set,
  only,
}: Props & {
  d: Partial<Draft>;
  values: Answers;
  set: (a: Answers) => void;
  only?: string[];
}) {
  const k = labels(lang);
  return (
    <>
      {Object.entries(questions(c, d))
        .filter(([id]) => !only || only.includes(id))
        .map(([id, q]) => {
          const list =
            q.type === "enum"
              ? q.constraint.split("|")
              : q.type === "boolean"
                ? [true, false]
                : [];
          return (
            <View key={id}>
              <Text style={s.text}>{promptFor(lang, id, q)}</Text>
              {list.length ? (
                <View style={s.row}>
                  {list.map((v) => (
                    <Action
                      key={String(v)}
                      name={
                        (values[id] === v ? "✓ " : "") +
                        (v === true ? k.yes : v === false ? k.no : v)
                      }
                      click={() => set({ ...values, [id]: v })}
                    />
                  ))}
                </View>
              ) : (
                <TextInput
                  style={s.input}
                  value={String(values[id] ?? "")}
                  keyboardType={q.type === "integer" ? "numeric" : "default"}
                  onChangeText={(v) => {
                    const a = { ...values };
                    if (v) a[id] = q.type === "integer" ? Number(v) : v;
                    else delete a[id];
                    set(a);
                  }}
                />
              )}
            </View>
          );
        })}
    </>
  );
}
export function Assisted({
  c,
  lang,
  d,
  set,
}: Props & { d: Draft; set: (d: Draft) => void }) {
  const k = labels(lang),
    a = d.assisted,
    t = words(lang);
  return (
    <View style={s.panel}>
      <Fields
        {...{ c, lang, d }}
        values={d.answers ?? {}}
        set={(answers) => set({ ...d, answers })}
      />
      {!c.current?.draft.filed_by?.helper && (
        <Action
          name={(a ? "✓ " : "") + k.assist}
          click={() =>
            set({
              ...d,
              assisted: a ? undefined : { role: "neighbor", consent: false },
            })
          }
        />
      )}
      {a && (
        <>
          <View style={s.row}>
            {roles.map((role, i) => (
              <Action
                key={role}
                name={(a.role === role ? "✓ " : "") + k.role[i]}
                click={() => set({ ...d, assisted: { ...a, role } })}
              />
            ))}
          </View>
          {c.secure && (
            <>
              <Text style={s.text}>
                {t("Alias (optional)", "टोपणनाव (ऐच्छिक)", "उपनाम (वैकल्पिक)")}
              </Text>
              <TextInput
                style={s.input}
                value={a.alias}
                maxLength={80}
                onChangeText={(alias) =>
                  set({ ...d, assisted: { ...a, alias } })
                }
              />
              <Text style={s.text}>
                {t("Phone (optional)", "फोन (ऐच्छिक)", "फोन (वैकल्पिक)")}
              </Text>
              <TextInput
                style={s.input}
                keyboardType="phone-pad"
                value={a.phone}
                onChangeText={(phone) =>
                  set({ ...d, assisted: { ...a, phone } })
                }
              />
            </>
          )}
          <Action
            name={(a.consent ? "✓ " : "○ ") + k.consent}
            click={() => set({ ...d, assisted: { ...a, consent: !a.consent } })}
          />
        </>
      )}
    </View>
  );
}
export function PolicyCase({ c, lang, r }: Props & { r: Ticket }) {
  const [note, write] = useState(""),
    [values, set] = useState<Answers>({}),
    k = labels(lang),
    t = words(lang),
    api = labCase(c, r);
  if (
    !r.impact &&
    !r.ai_review_required &&
    !r.verification &&
    !r.policy_version &&
    !r.linked_work?.length
  )
    return null;
  return (
    <View style={s.panel}>
      <MobileImpact lang={lang} value={r.impact} />
      {r.ai_review_required && (
        <Text style={s.text}>{signalLabels(lang).review}</Text>
      )}
      <MobileScan value={r.verification?.ai_check} lang={lang} />
      <Text style={s.text}>
        {r.policy_version} · {r.level ?? 0}/3{" "}
        {r.masked_count != null && " · PII " + r.masked_count}
      </Text>
      {!!r.notified_depts?.length && (
        <Text>
          {signalLabels(lang).notified} · {r.notified_depts.join(", ")}
        </Text>
      )}
      {r.linked_work?.map((x) => (
        <Text key={x.name} style={s.text}>
          {x.name} · {x.dept} · {x.frozen ? "⚠" : x.status.replaceAll("_", " ")}
          {x.status === "blocked" && " ← " + x.depends}
          {x.deadline
            ? " · " +
              t("Due", "मुदत", "नियत तिथि") +
              " " +
              new Date(x.deadline).toLocaleString(lang + "-IN")
            : ""}
        </Text>
      ))}
      {r.needs_human_intervention && (
        <Text style={s.text}>
          {t(
            "Human intervention required",
            "मानवी हस्तक्षेप आवश्यक",
            "मानवी हस्तक्षेप आवश्यक",
          )}
        </Text>
      )}
      {r.awaiting_confirmation && (
        <Text style={s.text}>
          {r.reminded
            ? t("Reminder queued", "स्मरणपत्र रांगेत", "अनुस्मारक कतार में")
            : t(
                "Awaiting citizen confirmation",
                "नागरिकाची पुष्टी बाकी",
                "नागरिक की पुष्टि बाकी",
              )}
        </Text>
      )}
      {!!r.followup?.length &&
        c.auth?.role !== "citizen" &&
        r.followup.map((id) => (
          <Text key={id}>{questions(c, r)[id]?.prompt ?? id}</Text>
        ))}
      {!!r.followup?.length && c.auth?.role === "citizen" && (
        <>
          <Fields {...{ c, lang, values, set }} only={r.followup} d={r} />
          <Action name={k.save} click={() => api.answer(values)} />
        </>
      )}
      {r.state === "IN_PROGRESS" &&
        r.evidence_mode === "officer_note" &&
        !r.oversight &&
        c.auth?.role !== "citizen" && (
          <>
            <Text style={s.text}>{k.note}</Text>
            <TextInput
              multiline
              maxLength={1000}
              style={s.input}
              value={note}
              onChangeText={write}
            />
            <Action
              name={k.send}
              click={() => c.run(() => c.complete(r, "", undefined, note))}
            />
          </>
        )}
      {r.verification && (
        <Text style={s.text}>
          {k.review} · {r.verification.verdict} · {r.verification.similarity}% ·
          GPS {r.verification.has_gps ? "✓" : "—"} · EXIF{" "}
          {r.verification.timestamp ? "✓" : "—"}
          {r.verification.mismatch && " · ⚠ GPS"}
          {!r.verification.paired &&
            t(
              " · Before photo missing",
              " · पूर्वीचा फोटो नाही",
              " · पहले की तस्वीर नहीं है",
            )}
        </Text>
      )}
      {r.verification?.pending &&
        c.auth?.role === "reviewer" &&
        (["approve", "retry", "flag"] as const)
          .filter((x) => x !== "approve" || r.verification?.paired)
          .map((x) => (
            <Action key={x} name={k[x]} click={() => api.decide(x)} />
          ))}
    </View>
  );
}
export function Lab({ c, lang }: Props) {
  const [open, show] = useState(false),
    [zone, selectZone] = useState(""),
    [dept, route] = useState(""),
    [reason, explain] = useState(""),
    l = useLab(c, lang),
    k = labels(lang),
    t = words(lang);
  return (
    <>
      <Action
        name={k.title}
        click={() => {
          show(true);
          void l.load();
        }}
      />
      <Modal
        visible={open}
        presentationStyle="pageSheet"
        onRequestClose={() => show(false)}
      >
        <ScrollView
          contentContainerStyle={{
            padding: 24,
            paddingTop: 48,
            gap: 12,
            backgroundColor: "#fff",
          }}
        >
          <Action name={"× " + k.title} click={() => show(false)} />
          <Action name={k.refresh} click={l.load} />
          {!!l.error && <Text style={s.text}>{l.error}</Text>}
          {c.events
            .filter((e) => e.kind === "task.loop")
            .slice(-3)
            .map((e) => (
              <Text key={e.seq} style={s.text}>
                {t("Hand-off loop", "हँडॉफ लूप", "हैंडऑफ़ लूप")}: {e.payload.ref} ·{" "}
                {e.payload.task} · {e.payload.from} → {e.payload.to}
              </Text>
            ))}
          {l.policy && (
            <View style={s.panel}>
              <Text style={s.text}>HackFusion · {l.policy.version}</Text>
              {l.policy.enabled && (
                <>
                  <View style={s.row}>
                    {["V1", "V2", "V3", "V4"].map((v) => (
                      <Action
                        key={v}
                        name={(v === l.target ? "✓ " : "") + v}
                        click={() => l.select(v)}
                      />
                    ))}
                  </View>
                  {l.target !== l.policy.version && (
                    <Action name={k.preview} click={() => l.change(false)} />
                  )}
                  <Text style={s.text}>
                    {t("Invalid V3 examples", "अवैध V3 नमुने", "अमान्य V3 उदाहरण")}
                  </Text>
                  <View style={s.row}>
                    {[
                      "duplicate_id",
                      "unknown_department",
                      "unknown_field",
                      "unsafe_closure",
                    ].map((v) => (
                      <Action
                        key={v}
                        name={v.replaceAll("_", " ")}
                        click={() => l.change(true, v)}
                      />
                    ))}
                  </View>
                  {l.diff?.error && <Text style={s.text}>{l.diff.error}</Text>}
                  {l.diff?.changes && (
                    <Text style={s.text}>
                      {l.diff.affected} ·{" "}
                      {t(
                        "Open cases affected",
                        "प्रभावित तक्रारी",
                        "प्रभावित मामले",
                      )}
                    </Text>
                  )}
                  <ScrollView nestedScrollEnabled style={{ maxHeight: 220 }}>
                    {l.diff?.changes?.map((x) => (
                      <Text key={x.ref} style={s.text}>
                        {x.ref} · {x.before} → {x.after} · {x.previous_days} →{" "}
                        {x.days} · {x.evidence_mode} ·{" "}
                        {x.escalation_hours?.join("h → ")}h ·{" "}
                        {x.missing.join(", ")}
                      </Text>
                    ))}
                  </ScrollView>
                  {l.diff?.status === "preview" && (
                    <Action
                      name={k.activate + " " + l.target}
                      click={() => l.change(true)}
                    />
                  )}
                </>
              )}
              {l.policy.enabled && (
                <View style={s.panel}>
                  <Text style={s.text}>
                    {t("Simulated clock", "चाचणी वेळ", "परीक्षण समय")}
                  </Text>
                  {[6, 24, 336, 0].map((hours) => (
                    <Action
                      key={hours}
                      name={
                        hours
                          ? "+" + hours + " h"
                          : t("Check deadlines", "मुदत तपासा", "समय सीमा जाँचें")
                      }
                      click={() => l.act("packs/clock", { hours })}
                    />
                  ))}
                </View>
              )}
              <Text style={s.text}>
                {t(
                  "PII and instruction check · synthetic text only",
                  "वैयक्तिक माहिती व सूचना तपासा · काल्पनिक मजकूर",
                  "निजी जानकारी और निर्देश जाँचें · काल्पनिक पाठ",
                )}
              </Text>
              <TextInput
                style={s.input}
                maxLength={2000}
                multiline
                value={l.sample}
                onChangeText={(value) => {
                  l.setSample(value);
                  l.result("");
                }}
              />
              {!!l.sample.trim() && (
                <Action
                  name={t("Check text", "मजकूर तपासा", "पाठ जाँचें")}
                  click={() => l.screen(l.sample)}
                />
              )}
              {!!l.probe && <Text style={s.text}>{l.probe}</Text>}
              {l.policy.log.slice(0, 5).map((x, i) => (
                <Text style={s.text} key={i}>
                  {x.version} · {x.error || x.status}
                </Text>
              ))}
              {(l.policy.snapshots ?? []).map((snap) => (
                <View key={snap.version} style={s.panel}>
                  <Text style={s.text}>
                    <Text style={{ fontWeight: "700" }}>{snap.version}</Text> ·{" "}
                    {snap.title}
                    {snap.version === l.policy?.version ? " · Active" : ""}
                  </Text>
                  <Text style={s.text}>
                    {snap.departments} {t("departments", "विभाग", "विभाग")} ·{" "}
                    {snap.categories} {t("categories", "श्रेणी", "श्रेणियाँ")} ·{" "}
                    {snap.local_rules}{" "}
                    {t("local rules", "स्थानिक नियम", "स्थानीय नियम")} ·{" "}
                    {snap.fields} {t("fields", "फील्ड", "फ़ील्ड")}
                  </Text>
                  {snap.examples.map((ex) => (
                    <Text key={ex.code} style={s.text}>
                      {ex.code} {ex.label} → {ex.department}{" "}
                      {ex.department_name} · {ex.sla_days}d ·{" "}
                      {ex.required_fields.length
                        ? ex.required_fields.join(", ")
                        : t(
                            "no extra questions",
                            "अतिरिक्त प्रश्न नाही",
                            "कोई अतिरिक्त प्रश्न नहीं",
                          )}{" "}
                      · {ex.evidence_mode} · {ex.escalation_hours.join("h → ")}h
                      {ex.review ? " · human review" : ""}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          )}
          <Text style={s.text}>
            {k.tasks} · {l.tasks.length}
          </Text>
          {!!l.tasks.length && (
            <>
              <TextInput
                style={s.input}
                placeholderTextColor="#526766"
                placeholder="D001"
                value={dept}
                onChangeText={route}
              />
              <TextInput
                style={s.input}
                placeholderTextColor="#526766"
                placeholder={t(
                  "Transfer reason",
                  "बदलीचे कारण",
                  "स्थानांतरण का कारण",
                )}
                value={reason}
                onChangeText={explain}
              />
            </>
          )}
          {l.tasks.map((x) => {
            const senior =
              c.auth?.role === "admin" ||
              (c.auth?.role === "department_head" && c.auth?.dept === x.dept);
            return (
              <View key={x.id} style={s.panel}>
                <Text style={s.text}>
                  {x.ref} · {x.name} · {x.dept} ·{" "}
                  {x.frozen
                    ? "⚠ " + t("Frozen", "स्थगित", "स्थगित")
                    : x.status.replace("_", " ")}
                </Text>
                {x.deadline && (
                  <Text style={s.text}>
                    {t("Owner", "मालक", "स्वामी")}: {x.owner ?? x.dept} ·{" "}
                    {t("Due", "मुदत", "नियत तिथि")}:{" "}
                    {new Date(x.deadline).toLocaleString(lang + "-IN")}
                  </Text>
                )}
                {x.depends && (
                  <Text style={s.text}>
                    {t("Waits for", "प्रतीक्षा", "प्रतीक्षा")}: {x.depends}
                  </Text>
                )}
                {x.basis && (
                  <Text style={s.text}>
                    {x.basis} · {x.verification}
                  </Text>
                )}
                {x.history.map((h, i) => (
                  <Text key={i} style={s.text}>
                    {h.from} → {h.to} · {h.reason}
                    {h.state_hash ? " · " + h.state_hash.slice(0, 10) : ""}
                  </Text>
                ))}
                {x.frozen && !senior && (
                  <Text style={s.text}>
                    {t(
                      "Awaiting department head release",
                      "विभागप्रमुखांच्या मुक्ततेची प्रतीक्षा",
                      "विभाग प्रमुख की मुक्ति की प्रतीक्षा",
                    )}
                  </Text>
                )}
                {c.auth?.role !== "reviewer" &&
                  (x.frozen
                    ? senior
                      ? ["release"]
                      : []
                    : x.status === "proposed"
                      ? ["approve", "dismiss"]
                      : x.status === "blocked" ||
                          x.status === "done" ||
                          x.status === "dismissed"
                        ? []
                        : [
                            x.status === "ready" ? "start" : "finish",
                            "transfer",
                          ]
                  ).map((action) => (
                    <Action
                      key={action}
                      name={action}
                      click={() =>
                        l.act("work/" + x.id, {
                          action,
                          revision: x.revision ?? 0,
                          reason,
                          department: dept,
                        })
                      }
                    />
                  ))}
              </View>
            );
          })}
          <Text style={s.text}>
            {k.hot} · {l.spots.length}
          </Text>
          {open && c.auth?.role !== "reviewer" && (
            <MobileReports
              c={c}
              lang={lang}
              zone={zone}
              selectZone={selectZone}
            />
          )}
          {!!l.spots.length && (
            <>
              <View style={{ height: 300 }}>
                <CivicMap
                  lang={lang}
                  online={c.online}
                  markers={hotspotPins(l.spots)}
                  selected={zone}
                  onOpen={(id) => selectZone(zone === id ? "" : id)}
                />
              </View>
              <Action name={zone || k.hot} click={() => selectZone("")} />
            </>
          )}
          {l.spots
            .filter((g) => !zone || zone === g.zone)
            .map((g) => (
              <View key={g.zone + g.category} style={s.panel}>
                <Text style={s.text}>
                  {g.recurring ? "🟠" : "🔵"} {g.zone} · {g.category}
                </Text>
                {g.simulated && (
                  <Text style={s.text}>
                    {t("Simulated dates", "चाचणी तारखा", "परीक्षण तिथियाँ")}
                  </Text>
                )}
                {g.cases.map((x) => (
                  <Text key={x.ref} style={s.text}>
                    {x.ref} · {x.at.slice(0, 10)}
                  </Text>
                ))}
                {g.recurring && (
                  <Text style={s.text}>{inspectionHint(g.category, lang)}</Text>
                )}
                {g.scheduled && (
                  <Text style={s.text}>
                    {t(
                      "Inspection scheduled",
                      "तपासणी नियोजित",
                      "निरीक्षण तय है",
                    )}
                  </Text>
                )}
                {g.recurring && !g.scheduled && c.auth?.role !== "district" && (
                  <Action
                    name={k.inspect}
                    click={() =>
                      l.act(
                        "hotspots/" +
                          g.cases[g.cases.length - 1].ref +
                          "/inspect",
                        {},
                      )
                    }
                  />
                )}
              </View>
            ))}
        </ScrollView>
      </Modal>
    </>
  );
}

function MobileReports({
  c,
  lang,
  zone,
  selectZone,
}: Props & { zone: string; selectZone: (zone: string) => void }) {
  const { area, assigned, areas, all, setAll, sent, recent, historyError } =
      useReports(c, zone),
    k = reportLabels(lang);
  return (
    <View style={s.panel}>
      <Text style={s.text}>{k.scope}</Text>
      <View style={s.row}>
        {[false, true].map((v) => (
          <Action
            key={String(v)}
            name={(v === all ? "✓ " : "") + (v ? k.all : k.recurring)}
            click={() => setAll(v)}
          />
        ))}
      </View>
      <Text style={s.text}>
        {k.area} · {area || k.choose}
      </Text>
      {!assigned && (
        <ScrollView horizontal>
          {areas.map((x) => (
            <Action
              key={x}
              name={(x === area ? "✓ " : "") + x}
              click={() => selectZone(x)}
            />
          ))}
        </ScrollView>
      )}
      {area && (
        <MobileReportForm key={area + all} {...{ c, lang, area, all, sent }} />
      )}
      {historyError && <Text>{k.historyError}</Text>}
      {recent.length > 0 && <Text style={s.text}>{k.recent}</Text>}
      {recent.map((r) => (
        <View key={r.report_id}>
          <Text style={s.text}>
            {r.zone} · {r.created?.slice(0, 10)} · {k.source[r.source]}{" "}
            {r.simulated && k.simulated}
          </Text>
          <Text>{r.summary}</Text>
          <Text>{r.departments.join(", ")}</Text>
        </View>
      ))}
    </View>
  );
}
function MobileReportForm(props: FormProps) {
  const { k, report, summary, edit, busy, error, changed, run } = useReportForm(
    props,
    randomUUID,
  );
  return (
    <View style={{ gap: 8 }}>
      {busy ? (
        <Text>{k.busy}</Text>
      ) : (
        <Action name={k.preview} click={() => void run()} />
      )}
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      {report && (
        <>
          <Text style={s.text}>
            {report.total_cases} {k.cases} · {report.recurring_count} {k.avg}{" "}
            {report.avg_impact_score ?? "—"}
          </Text>
          <Text>
            {report.date_range.map((x) => x.slice(0, 10)).join(" – ")}{" "}
            {report.simulated && k.simulated}
          </Text>
          <Text>{report.departments.join(", ")}</Text>
          <Text>
            {changed ? k.source.manual : k.source[report.source]} · {k.private}
          </Text>
          <TextInput
            accessibilityLabel={k.summary}
            multiline
            style={s.input}
            maxLength={750}
            value={summary}
            onChangeText={edit}
            editable={!busy && !report.dispatch}
          />
          <Text>{k.note}</Text>
          {report.dispatch ? (
            report.dispatch.map((d) => (
              <Text key={d.dept}>
                {d.dept} ·{" "}
                {d.in_app_sent
                  ? k.sent + " (" + d.recipient_count + ")"
                  : k.none}
              </Text>
            ))
          ) : !report.total_cases ? (
            <Text>{k.empty}</Text>
          ) : (
            !busy &&
            !!summary.trim() && (
              <Action
                name={changed ? k.edit : k.send(report.departments.length)}
                click={() => void run(!changed, changed)}
              />
            )
          )}
        </>
      )}
    </View>
  );
}
