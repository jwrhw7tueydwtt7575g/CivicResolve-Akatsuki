import { useState } from "react";
import { ScrollView, StyleSheet, Text, View, Pressable } from "react-native";
import {
  useCaseTransfer,
  type Client,
  type Ticket,
  type AdminWorkspace,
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
type Props = { board: AdminWorkspace; lang: Locale };
function Pill({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[s.pill, active && s.pillOn]}
    >
      <Text style={[s.pillText, active && s.pillTextOn]}>{label}</Text>
    </Pressable>
  );
}

export function AdminPanel({ board, lang }: Props) {
  const { data, role, zone, dept, enter } = board;
  const error = board.failed && (
    <Pill
      label={j(lang, "failedAdmin") + " · " + labels[lang][25]}
      active={false}
      onPress={board.retry}
    />
  );
  if (!data) return error || <Text>{j(lang, "loadAdmin")}</Text>;
  const { cards, staff, groups, canInspect } = adminDirectory(
    data,
    dept,
    zone,
    role,
    lang,
  );
  const totals: [string, number][] = [
    [j(lang, "openCases"), data.totals.open],
    [j(lang, "overdue"), data.totals.overdue],
    [j(lang, "resolvedCases"), data.totals.resolved],
    [j(lang, "closedCases"), data.totals.closed],
    [j(lang, "protectedPrivate"), data.totals.restricted_open],
  ];
  return (
    <View style={s.card}>
      <Text style={s.heading}>{j(lang, "adminOperations")}</Text>
      {error}
      {!zone && !dept && (
        <View style={s.kpis}>
          {totals.map(([label, value]) => (
            <View key={label} style={s.kpi}>
              <Text style={s.kpiLabel}>{label}</Text>
              <Text style={s.kpiValue}>{value}</Text>
            </View>
          ))}
        </View>
      )}
      {dept ? (
        <View style={s.row}>
          <Pill
            label={j(lang, "allDepartments")}
            active={false}
            onPress={() => enter("")}
          />
          <Text style={[s.staffName, { flex: 1, alignSelf: "center" }]}>
            {departmentText(dept, lang)}
          </Text>
        </View>
      ) : (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: board.expanded }}
            onPress={board.toggleCards}
            style={s.teamHead}
          >
            <Text style={s.load}>
              {j(lang, board.expanded ? "collapseDepts" : "expandDepts")} ·{" "}
              {cards.length}
            </Text>
            <Text style={s.teamToggle}>{board.expanded ? "−" : "+"}</Text>
          </Pressable>
          <ScrollView
            horizontal={!board.expanded}
            scrollEnabled={!board.expanded}
          >
            <View style={[s.row, board.expanded && { flexWrap: "wrap" }]}>
              {cards.map((card) => (
                <Pressable
                  key={card.code}
                  accessibilityRole="button"
                  style={[
                    s.staffRow,
                    board.expanded && { flexBasis: "46%", flexGrow: 1 },
                  ]}
                  onPress={() => enter(card.code)}
                >
                  <Text style={s.staffName}>{card.title}</Text>
                  <Text style={s.load}>
                    {card.count} · {j(lang, "openCases")}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </>
      )}
      {board.notice && (
        <Text accessibilityLiveRegion="polite" style={s.load}>
          {board.notice.ref} · {j(lang, "transferred")}
        </Text>
      )}
      <ScrollView horizontal>
        <View style={s.row}>
          <Pill
            label={j(lang, "allAreas")}
            active={!zone}
            onPress={() => enter(dept, "")}
          />
          {data.zones
            .filter(
              (z) =>
                !dept ||
                data.departments.some((d) => d.code === dept && d.zone === z),
            )
            .map((z) => (
              <Pill
                key={z}
                label={zoneText(z, lang)}
                active={zone === z}
                onPress={() => enter(dept, z === zone ? "" : z)}
              />
            ))}
        </View>
      </ScrollView>
      <ScrollView horizontal>
        <View style={s.row}>
          {groups.map((g) => (
            <Pill
              key={g.key}
              label={g.title + " · " + g.count}
              active={role === g.key}
              onPress={() =>
                role === g.key ? board.toggleTeam() : board.selectRole(g.key)
              }
            />
          ))}
        </View>
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: board.teamOpen }}
        onPress={board.toggleTeam}
        style={s.teamHead}
      >
        <Text style={s.teamTitle}>
          {j(lang, "team")} · {staff.length}
        </Text>
        <Text style={s.teamToggle}>{board.teamOpen ? "−" : "+"}</Text>
      </Pressable>
      {board.teamOpen && (
        <View style={s.staff}>
          <Text style={s.sub}>{j(lang, "staffScope")}</Text>
          {!staff.length && <Text>{j(lang, "noStaff")}</Text>}
          {staff.map((p) => (
            <Pressable
              key={p.account}
              accessibilityRole="button"
              disabled={!canInspect(p)}
              style={s.staffRow}
              onPress={() => enter(p.dept ?? "", p.zone ?? zone)}
            >
              <Text style={s.staffName}>
                {p.account} · {roleName(p.role, lang)}
              </Text>
              <Text style={s.sub}>
                {p.dept
                  ? departmentText(p.dept, lang)
                  : j(lang, "allDepartments")}{" "}
                · {p.zone ? zoneText(p.zone, lang) : j(lang, "allAreas")}
              </Text>
              {p.dept && !canInspect(p) && (
                <Text style={s.sub}>{j(lang, "noPublicQueue")}</Text>
              )}
              {canInspect(p) && (
                <Text style={s.load}>
                  {p.open_cases} · {j(lang, "openCases")}
                </Text>
              )}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function RoutingPanel({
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
  const [open, toggle] = useState(false);
  const m = useCaseTransfer(c, r, data, (code) => board.sent(r.ref, code));
  return (
    <View style={s.card}>
      <Pill
        label={
          j(lang, "routing") + " · " + departmentText(r.department ?? "", lang)
        }
        active={open}
        onPress={() => toggle(!open)}
      />
      {open && (
        <>
          {r.route_hint && (
            <Pill
              label={
                j(lang, "useSuggestion") +
                " · " +
                departmentText(r.route_hint.department, lang) +
                " · " +
                categoryText(r.route_hint.category, lang)
              }
              active={m.category === r.route_hint.category}
              onPress={m.useHint}
            />
          )}
          <Text style={s.staffName}>
            {j(lang, "destination")} · {zoneText(r.zone, lang)}
          </Text>
          <ScrollView horizontal>
            <View style={s.row}>
              {m.routes.map((d) => (
                <Pill
                  key={d.code}
                  label={departmentText(d.code, lang)}
                  active={d.code === m.department}
                  onPress={() => m.setDepartment(d.code)}
                />
              ))}
            </View>
          </ScrollView>
          {!!m.department && (
            <>
              <Text style={s.load}>
                {departmentText(m.department, lang)} ·{" "}
                {m.team.map((p) => p.account).join(", ") ||
                  j(lang, "noCoverage")}
              </Text>
              {m.categories.map((code) => (
                <Pill
                  key={code}
                  label={categoryText(code, lang)}
                  active={m.category === code}
                  onPress={() => m.setCategory(code)}
                />
              ))}
              {!!m.category && (
                <>
                  <Text style={s.sub}>{j(lang, "transferNote")}</Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!m.valid}
                    style={[s.pill, s.pillOn, !m.valid && { opacity: 0.6 }]}
                    onPress={m.submit}
                  >
                    <Text style={s.pillTextOn}>{j(lang, "transferCase")}</Text>
                  </Pressable>
                </>
              )}
              {c.error && <Text accessibilityRole="alert">{c.error}</Text>}
            </>
          )}
        </>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  card: {
    gap: 8,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dce8e5",
    backgroundColor: "#fff",
  },
  heading: { fontSize: 18, fontWeight: "700", color: "#163738" },
  sub: { fontSize: 12, lineHeight: 17, color: "#526765" },
  row: { flexDirection: "row", gap: 6, paddingVertical: 2 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 99,
    borderWidth: 1,
    borderColor: "#c6dad5",
    backgroundColor: "#f4f8f6",
  },
  pillOn: { backgroundColor: "#00675d", borderColor: "#00675d" },
  pillText: { fontSize: 12, fontWeight: "600", color: "#214543" },
  pillTextOn: { color: "white" },
  kpis: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  kpi: {
    flexGrow: 1,
    flexBasis: "30%",
    minWidth: 92,
    padding: 8,
    borderRadius: 12,
    backgroundColor: "#eef6f4",
    gap: 2,
  },
  kpiLabel: { fontSize: 11, color: "#526765" },
  kpiValue: { fontSize: 20, fontWeight: "700", color: "#163738" },
  teamHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
    marginTop: 2,
  },
  teamTitle: { fontSize: 14, fontWeight: "700", color: "#163738" },
  teamToggle: { fontSize: 16, color: "#526765" },
  staff: { gap: 6 },
  staffRow: {
    gap: 1,
    padding: 8,
    borderRadius: 10,
    backgroundColor: "#f6faf8",
    borderWidth: 1,
    borderColor: "#e1ece8",
  },
  staffName: { fontSize: 14, fontWeight: "700", color: "#163738" },
  load: { fontSize: 12, fontWeight: "600", color: "#00675d" },
});
