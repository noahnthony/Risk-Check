// Pure logic shared by both pages: control selection, checklist building and exports.
// No DOM access here, so the module can also be imported and tested from Node.

// --------------------------------------------------------------------------- //
// Shared copy
// --------------------------------------------------------------------------- //
export const CUSTOMIZE_TITLE = "Starting template: tailor before use";
export const CUSTOMIZE_BODY =
  "This checklist is a starting point, not a finished assessment. Review each control " +
  "against your environment, risk appetite and policies: remove what doesn't apply, add " +
  "what's missing, assign owners and set testing frequencies. Framework references are " +
  "indicative, so confirm them against the current standard before relying on them for " +
  "audit or compliance.";

export function customizationMarkdown() {
  return [`> **${CUSTOMIZE_TITLE}.** ${CUSTOMIZE_BODY}`];
}

// --------------------------------------------------------------------------- //
// Domain checklist
// --------------------------------------------------------------------------- //
// Sidebar option -> template file in data/domains/. "Custom" uses the generic template.
export const DOMAINS = {
  "IT Technology Risk": "it_technology_risk.json",
  "AI Governance & Risk": "ai_governance.json",
  "Data Validation & Quality": "data_quality.json",
  "Cybersecurity Controls": "cybersecurity_controls.json",
  "Healthcare IT Risk": "healthcare_it.json",
  Custom: "generic.json",
};
// Frameworks the templates are mapped to (keys match each control's "refs").
export const FRAMEWORKS = {
  "NIST CSF": "NIST Cybersecurity Framework 2.0",
  "ISO 27001": "ISO/IEC 27001:2022",
  "SOC 2": "SOC 2 Trust Services Criteria",
  HIPAA: "HIPAA (45 CFR Part 164)",
};
export const FRAMEWORK_OPTIONS = ["None", ...Object.keys(FRAMEWORKS), "Custom"];
const PRIORITY_WEIGHT = { High: 3, Medium: 2, Low: 1 };
// Ranking bonuses on top of the priority weight.
const FRAMEWORK_BONUS = 1.5;
const CONTEXT_BONUS = 0.75; // per matching context term, at most two terms
const STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "based", "by", "company", "for", "from",
  "has", "have", "in", "into", "is", "its", "large", "medium", "mid", "of", "on",
  "or", "our", "people", "size", "sized", "small", "staff", "that", "the", "their",
  "this", "to", "use", "uses", "using", "we", "with", "employees", "around", "about",
]);

const hasOwn = (obj, key) => key != null && Object.prototype.hasOwnProperty.call(obj, key);
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Keywords from the free-text context, lightly stemmed (vendors -> vendor). */
export function contextTerms(context) {
  const terms = new Set();
  for (const word of context.toLowerCase().match(/[a-z0-9][a-z0-9&+-]*/g) ?? []) {
    if (word.length < 3 || STOPWORDS.has(word) || /^[0-9]+$/.test(word)) continue;
    terms.add(word.length > 4 && word.endsWith("s") ? word.slice(0, -1) : word);
  }
  return [...terms].sort(byCodePoint);
}

/**
 * Pick `count` controls, keeping every category represented.
 *
 * Controls are ranked by priority, then boosted when they map to the selected
 * framework or mention terms from the context. Each category's best control is
 * taken first, the rest are filled by rank, and template order is restored.
 */
export function selectControls(template, count, framework, context) {
  const terms = contextTerms(context);
  const patterns = terms.map((t) => [t, new RegExp(`\\b${escapeRegExp(t)}`)]);
  const scored = [];
  template.categories.forEach((category, c) => {
    category.items.forEach((item, i) => {
      const text = [
        item.control, item.risk, item.test, item.owner,
        ...item.evidence, item.other ?? "",
      ].join(" ").toLowerCase();
      const hits = patterns.filter(([, re]) => re.test(text)).map(([t]) => t);
      let score = PRIORITY_WEIGHT[item.priority];
      score += hasOwn(item.refs, framework) ? FRAMEWORK_BONUS : 0;
      score += CONTEXT_BONUS * Math.min(hits.length, 2);
      scored.push({ score, c, i, hits });
    });
  });
  const ranked = [...scored].sort((a, b) => b.score - a.score || a.c - b.c || a.i - b.i);

  const chosen = new Map();
  const key = (s) => `${s.c},${s.i}`;
  if (count >= template.categories.length) {
    template.categories.forEach((_, c) => {
      const best = ranked.find((s) => s.c === c);
      chosen.set(key(best), best);
    });
  }
  for (const s of ranked) {
    if (chosen.size >= count) break;
    if (!chosen.has(key(s))) chosen.set(key(s), s);
  }

  const picks = [...chosen.values()];
  const categories = [];
  template.categories.forEach((category, c) => {
    const items = picks
      .filter((s) => s.c === c)
      .sort((a, b) => a.i - b.i)
      .map((s) => category.items[s.i]);
    if (items.length) categories.push({ ...category, items });
  });
  const matched = [...new Set(picks.flatMap((s) => s.hits))].sort(byCodePoint);
  return { categories, matched };
}

/** Build a checklist result from the sidebar settings and the loaded template. */
export function buildResult(settings, template, now = new Date()) {
  const fw = settings.framework;
  const framework = fw === "None" ? null : fw;
  const label = fw === "Custom"
    ? settings.customFramework || "Custom framework"
    : FRAMEWORKS[fw] ?? null;
  const { categories, matched } = selectControls(template, settings.count, framework, settings.context);
  const domain = settings.domain === "Custom"
    ? settings.customDomain || "Custom risk domain"
    : settings.domain;
  return {
    settings: { ...settings },
    domain,
    references: template.references,
    framework,
    frameworkLabel: label,
    context: settings.context,
    categories,
    matchedTerms: matched,
    generated: now,
  };
}

/** Framework reference columns for the export, depending on the selection. */
function frameworkColumns(result) {
  const fw = result.framework;
  if (hasOwn(FRAMEWORKS, fw)) return [[`${fw} reference`, (item) => item.refs[fw] ?? ""]];
  if (fw === "Custom") return [[`${result.frameworkLabel} reference`, () => ""]];
  return Object.keys(FRAMEWORKS).map((name) => [name, (item) => item.refs[name] ?? ""]);
}

/** One row per control, with every attribute as a column plus tracking columns. */
export function domainRows(result) {
  const columns = frameworkColumns(result);
  const header = [
    "Category", "ID", "Control", "Risk addressed", "Priority", "Control type",
    "Frequency", "Suggested owner", ...columns.map(([name]) => name),
    "Test procedure", "Example evidence", "Other references", "Status", "Owner", "Notes",
  ];
  const rows = [];
  for (const category of result.categories) {
    for (const item of category.items) {
      rows.push([
        category.name, item.id, item.control, item.risk, item.priority, item.type,
        item.frequency, item.owner, ...columns.map(([, get]) => get(item)),
        item.test, item.evidence.join("; "), item.other ?? "", "Not started", "", "",
      ]);
    }
  }
  return { header, rows };
}

export function domainCsv(result) {
  const { header, rows } = domainRows(result);
  // Byte order mark so Excel opens the UTF-8 file with the right encoding.
  return "\uFEFF" + toCsv(header, rows);
}

export function itemRefs(item, result) {
  const fw = result.framework;
  if (hasOwn(FRAMEWORKS, fw)) {
    const ref = item.refs[fw];
    return [ref ? `${fw} ${ref}` : `${fw}: no direct mapping`];
  }
  if (fw === "Custom") return [];
  return Object.entries(item.refs).map(([name, ref]) => `${name} ${ref}`);
}

export function domainMarkdown(result) {
  const total = result.categories.reduce((n, c) => n + c.items.length, 0);
  const lines = [
    `# ${result.domain}: Risk Control Checklist`,
    "",
    `- **Generated:** ${formatLongDate(result.generated)}`,
    `- **Framework:** ${result.frameworkLabel || "None selected"}`,
  ];
  if (result.context) lines.push(`- **Context:** ${result.context}`);
  lines.push(
    `- **Scope:** ${total} controls across ${result.categories.length} categories`,
    `- **Template sources:** ${result.references}`,
    "",
    ...customizationMarkdown(),
  );
  result.categories.forEach((category, index) => {
    lines.push("", `## ${index + 1}. ${category.name}`, "", `_${category.objective}_`, "");
    for (const item of category.items) {
      const meta = [
        `Priority: ${item.priority}`,
        `Type: ${item.type}`,
        `Frequency: ${item.frequency}`,
        `Suggested owner: ${item.owner}`,
      ];
      lines.push(`- [ ] **${item.id}** ${item.control}`);
      lines.push(`  - **Risk addressed:** ${item.risk}`);
      lines.push(`  - ${meta.join(" | ")}`);
      const refs = itemRefs(item, result);
      if (refs.length) lines.push(`  - Framework: ${refs.join(" | ")}`);
      lines.push(`  - **How to test:** ${item.test}`);
      lines.push("  - **Example evidence:**");
      for (const e of item.evidence) lines.push(`    - ${e}`);
      if (item.other) lines.push(`  - Other references: ${item.other}`);
    }
  });
  return lines.join("\n") + "\n";
}

// --------------------------------------------------------------------------- //
// Template builder
// --------------------------------------------------------------------------- //
export const SEVERITIES = ["High", "Medium", "Low"];
export const SIZES = ["Small", "Medium", "Large"];
// Default due date for each item, in days after the project start date.
export const DUE_OFFSETS = { High: 7, Medium: 21, Low: 45 };
export const COLUMNS = [
  "Done", "ID", "Template", "Section", "Item", "Severity",
  "Guidance", "Owner", "Due date", "Notes",
];

export function countItems(template) {
  return template.sections.reduce((n, section) => n + section.items.length, 0);
}

/** Flatten the selected templates into one checklist (array of row objects). */
export function buildChecklist(templates, selected, size, severities, owner, start, customItems) {
  const byName = new Map(templates.map((t) => [t.name, t]));
  const maxSize = SIZES.indexOf(size);
  const rows = [];
  for (const name of selected) {
    for (const section of byName.get(name).sections) {
      for (const item of section.items) {
        if (SIZES.indexOf(item.min_size ?? "Small") > maxSize) continue;
        if (!severities.includes(item.severity)) continue;
        rows.push({
          Done: false,
          ID: item.id,
          Template: name,
          Section: section.name,
          Item: item.text,
          Severity: item.severity,
          Guidance: item.guidance ?? "",
          Owner: owner,
          "Due date": addDays(start, DUE_OFFSETS[item.severity]),
          Notes: "",
        });
      }
    }
  }
  customItems.forEach((text, i) => {
    rows.push({
      Done: false,
      ID: `CUS-${String(i + 1).padStart(2, "0")}`,
      Template: "Custom",
      Section: "Custom items",
      Item: text,
      Severity: "Medium",
      Guidance: "",
      Owner: owner,
      "Due date": addDays(start, DUE_OFFSETS.Medium),
      Notes: "",
    });
  });
  return rows;
}

/** Ordered unique values, in order of first appearance. */
function unique(values) {
  return [...new Set(values)];
}

/** Item counts per section and severity, with a total per section. */
export function severityBySection(rows) {
  return unique(rows.map((r) => r.Section)).map((section) => {
    const inSection = rows.filter((r) => r.Section === section);
    const counts = Object.fromEntries(
      SEVERITIES.map((s) => [s, inSection.filter((r) => r.Severity === s).length]),
    );
    return { section, ...counts, Total: inSection.length };
  });
}

/** Completion per section. */
export function progressBySection(rows) {
  return unique(rows.map((r) => r.Section)).map((section) => {
    const inSection = rows.filter((r) => r.Section === section);
    const done = inSection.filter((r) => r.Done).length;
    return { section, items: inSection.length, done, progress: done / inSection.length };
  });
}

function cellText(column, value) {
  if (column === "Done") return value ? "True" : "False";
  return value ?? "";
}

export function checklistCsv(rows) {
  return toCsv(COLUMNS, rows.map((row) => COLUMNS.map((c) => cellText(c, row[c]))));
}

export function checklistMarkdown(rows, project, today = new Date()) {
  const lines = [
    `# ${project}: Risk Checklist`,
    "",
    `_Generated ${formatLongDate(today)}_`,
    "",
    ...customizationMarkdown(),
  ];
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.Template}\u0000${row.Section}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  for (const group of groups.values()) {
    lines.push("", `## ${group[0].Template} / ${group[0].Section}`, "");
    for (const row of group) {
      const box = row.Done ? "x" : " ";
      const meta = [row.Severity];
      if (row.Owner) meta.push(`owner: ${row.Owner}`);
      if (row["Due date"]) meta.push(`due: ${row["Due date"]}`);
      lines.push(`- [${box}] **${row.ID}** ${row.Item} (${meta.join(", ")})`);
      if (row.Notes) lines.push(`  - Notes: ${row.Notes}`);
    }
  }
  return lines.join("\n") + "\n";
}

/** The checklist as an Excel workbook (Uint8Array), one sheet with a frozen header row. */
export function checklistXlsx(rows) {
  const widths = COLUMNS.map((c) => {
    const longest = Math.max(
      c.length,
      ...rows.map((r) => (c === "Done" ? (r.Done ? 4 : 0) : String(r[c] ?? "").length)),
    );
    return Math.min(longest + 2, 60);
  });
  const header = COLUMNS.map((c, j) => stringCell(cellRef(j, 1), c, 1));
  const body = rows.map((row, i) => {
    const r = i + 2;
    const cells = COLUMNS.map((c, j) => {
      const ref = cellRef(j, r);
      const value = row[c];
      if (c === "Done") return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
      if (c === "Due date") {
        return value ? `<c r="${ref}" s="2"><v>${excelSerial(value)}</v></c>` : "";
      }
      return value ? stringCell(ref, value, 0) : "";
    });
    return `<row r="${r}">${cells.join("")}</row>`;
  });
  const sheet =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>` +
    `<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${widths.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData><row r="1">${header.join("")}</row>${body.join("")}</sheetData>` +
    `</worksheet>`;
  const files = {
    "[Content_Types].xml":
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      `</Types>`,
    "_rels/.rels":
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`,
    "xl/workbook.xml":
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets><sheet name="Checklist" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels":
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`,
    "xl/styles.xml":
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>` +
      `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>` +
      `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="3">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>` +
      `<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>` +
      `</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    "xl/worksheets/sheet1.xml": sheet,
  };
  return zip(files);
}

// --------------------------------------------------------------------------- //
// Helpers
// --------------------------------------------------------------------------- //
export function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "checklist";
}

function csvField(value) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header, rows) {
  return [header, ...rows].map((row) => row.map(csvField).join(",")).join("\n") + "\n";
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const pad2 = (n) => String(n).padStart(2, "0");

/** 18 December 2026 */
export function formatLongDate(d) {
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** 18 Dec 2026, 16:40 */
export function formatShortDateTime(d) {
  return `${pad2(d.getDate())} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}, ` +
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 20261218 */
export function compactDate(d) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

/** Today's local date as YYYY-MM-DD. */
export function isoToday(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Add days to a YYYY-MM-DD date, without time-zone drift. */
export function addDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

function excelSerial(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
}

function cellRef(col, row) {
  let name = "";
  for (let n = col + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return `${name}${row}`;
}

function xmlEscape(text) {
  return String(text)
    // Characters XML 1.0 does not allow.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stringCell(ref, value, style) {
  const s = style ? ` s="${style}"` : "";
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A minimal ZIP archive (stored, no compression) from a {path: text} map. */
function zip(files) {
  const encoder = new TextEncoder();
  const DOS_TIME = 0;
  const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
  const local = [];
  const central = [];
  let offset = 0;
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const crc = crc32(data);

    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true);
    head.setUint16(4, 20, true); // version needed
    head.setUint16(6, 0x0800, true); // UTF-8 names
    head.setUint16(8, 0, true); // stored
    head.setUint16(10, DOS_TIME, true);
    head.setUint16(12, DOS_DATE, true);
    head.setUint32(14, crc, true);
    head.setUint32(18, data.length, true);
    head.setUint32(22, data.length, true);
    head.setUint16(26, name.length, true);
    head.setUint16(28, 0, true);
    local.push(new Uint8Array(head.buffer), name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true); // version made by
    entry.setUint16(6, 20, true); // version needed
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, DOS_TIME, true);
    entry.setUint16(14, DOS_DATE, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);

    offset += 30 + name.length + data.length;
  }
  const centralSize = central.reduce((n, part) => n + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const parts = [...local, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}
