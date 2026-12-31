import type { Locale } from "./index";
import type { AdminOverview, AdminStaff } from "../contracts";
import { journey as j } from "./journey";

const departments: Record<string, string[]> = {
  utilities: ["Water & utilities", "पाणी व नागरी सेवा", "पानी और जन सेवाएँ"],
  care: ["Citizen care", "नागरिक सेवा", "नागरिक सहायता"],
  D001: ["Roads & public works", "रस्ते व सार्वजनिक बांधकाम", "सड़क और लोक निर्माण"],
  D002: ["Water supply", "पाणीपुरवठा", "जल आपूर्ति"],
  D003: ["Sanitation", "स्वच्छता", "सफाई"],
  D004: ["Public health", "सार्वजनिक आरोग्य", "जन स्वास्थ्य"],
  D005: ["Electricity & lighting", "वीज व पथदिवे", "बिजली और स्ट्रीट लाइट"],
  D006: ["Revenue & land", "महसूल व जमीन", "राजस्व और भूमि"],
  D007: ["Rural development", "ग्रामविकास", "ग्रामीण विकास"],
  D008: ["Municipal services", "नगरपालिका सेवा", "नगर सेवाएँ"],
  D009: ["Women & child development", "महिला व बालविकास", "महिला और बाल विकास"],
  D010: ["Social justice", "सामाजिक न्याय", "सामाजिक न्याय"],
  D011: ["Education", "शिक्षण", "शिक्षा"],
  D012: ["Transport", "वाहतूक", "परिवहन"],
  D013: ["Agriculture", "कृषी", "कृषि"],
  D014: ["Animal husbandry", "पशुसंवर्धन", "पशुपालन"],
  D015: ["Food & civil supplies", "अन्न व नागरी पुरवठा", "खाद्य और नागरिक आपूर्ति"],
  D016: ["Public safety", "सार्वजनिक सुरक्षा", "जन सुरक्षा"],
  D017: ["Women’s support", "महिला सहाय्य", "महिला सहायता"],
  D018: ["Child protection", "बाल संरक्षण", "बाल संरक्षण"],
  D019: ["Disaster management", "आपत्ती व्यवस्थापन", "आपदा प्रबंधन"],
  D020: ["Grievance coordination", "तक्रार समन्वय", "शिकायत समन्वय"],
};
export function departmentText(code: string, lang: Locale) {
  return Object.hasOwn(departments, code)
    ? departments[code][lang === "mr" ? 1 : lang === "hi" ? 2 : 0]
    : code;
}
const roles: Record<string, Parameters<typeof j>[1]> = {
  admin: "roleAdmin",
  officer: "roleOfficer",
  supervisor: "roleSupervisor",
  reviewer: "roleReviewer",
  department_head: "roleDepartmentHead",
  district: "roleDistrict",
  local_leader: "roleLocalLeader",
};
export function roleName(role: string, lang: Locale) {
  return roles[role] ? j(lang, roles[role]) : role;
}
export function adminDirectory(
  data: AdminOverview,
  dept: string,
  zone: string,
  role: string,
  lang: Locale,
) {
  const counts = new Map<string, number>();
  for (const route of data.departments) {
    if (zone && zone !== route.zone) continue;
    counts.set(route.code, (counts.get(route.code) ?? 0) + route.open_cases);
  }
  const cards = Array.from(counts, ([code, count]) => ({
    code,
    count,
    title: departmentText(code, lang),
  })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
  const canInspect = (p: AdminStaff) =>
    !!p.dept &&
    data.departments.some(
      (d) => d.code === p.dept && (!p.zone || p.zone === d.zone),
    );
  const team = data.staff.filter(
    (p) => (!dept || p.dept === dept) && (!zone || !p.zone || p.zone === zone),
  );
  return {
    cards,
    staff: team.filter((p) => !role || p.role === role),
    groups: (
      ["officer", "supervisor", "department_head", "reviewer"] as const
    ).map((key) => ({
      key,
      title: roleName(key, lang),
      count: team.filter((p) => p.role === key).length,
    })),
    canInspect,
  };
}
