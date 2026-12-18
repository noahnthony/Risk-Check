// UI for both pages. All data stays in the browser: nothing is sent to a server.
import * as L from "./logic.js";

const sidebar = document.getElementById("sidebar");
const main = document.getElementById("main");
const toasts = document.getElementById("toasts");

let DATA = null; // { domains: {file: template}, templates: [template] }

const state = {
  domain: {
    settings: {
      domain: Object.keys(L.DOMAINS)[0],
      customDomain: "",
      framework: "None",
      customFramework: "",
      context: "",
      count: 25,
    },
    result: null,
    justGenerated: false,
    expandAll: false,
  },
  builder: {
    form: null, // set once templates load
    showGuidance: true,
    checklist: null,
    project: "",
    justGenerated: false,
    tab: "checklist",
    warning: "",
  },
};

// --------------------------------------------------------------------------- //
// DOM helpers
// --------------------------------------------------------------------------- //
/** Create an element. Text children are always inserted as text, never as HTML. */
function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key in el) el[key] = value;
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

const ICONS = {
  doc: "M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8",
  table: "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14",
  sparkle: "M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name]);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.append(path);
  return svg;
}

let uid = 0;
const nextId = (prefix) => `${prefix}-${++uid}`;

function field(label, control, help) {
  const id = control.id || (control.id = nextId("f"));
  return h("div", { class: "field" },
    h("label", { for: id }, label),
    control,
    help ? h("span", { class: "help" }, help) : null,
  );
}

function select(options, value, onchange) {
  return h("select", { class: "input", onchange: (e) => onchange(e.target.value) },
    options.map((o) => h("option", { value: o, selected: o === value }, o)));
}

function alertBox(kind, title, body) {
  return h("div", { class: `alert alert-${kind}`, role: kind === "warning" ? "alert" : null },
    body ? [h("strong", null, title), body] : title);
}

function customizationNote() {
  return alertBox("info", L.CUSTOMIZE_TITLE, L.CUSTOMIZE_BODY);
}

function metric(label, value, title) {
  return h("div", { class: "metric", title },
    h("div", { class: "metric-label" }, label),
    h("div", { class: "metric-value" }, String(value)));
}

const percent = (x) => `${Math.round(x * 100)}%`;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function toast(message) {
  const el = h("div", { class: "toast" }, message);
  toasts.append(el);
  setTimeout(() => el.remove(), 3000);
}

function download(data, filename, type, label) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h("a", { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`${label} downloaded`);
}

// --------------------------------------------------------------------------- //
// Domain checklist page
// --------------------------------------------------------------------------- //
const PRIORITY_BADGE = { High: "badge-red", Medium: "badge-orange", Low: "" };

function domainSettings() {
  const s = state.domain.settings;
  return {
    ...s,
    customDomain: s.customDomain.trim(),
    customFramework: s.customFramework.trim(),
    context: s.context.trim(),
  };
}

function renderDomainSidebar() {
  const s = state.domain.settings;
  const update = (key) => (value) => {
    s[key] = value;
    customDomainField.hidden = s.domain !== "Custom";
    customFrameworkField.hidden = s.framework !== "Custom";
    if (key === "domain") renderTemplateCard();
    updateStale();
  };

  const customDomainField = field(
    "Custom domain name",
    h("input", {
      class: "input", value: s.customDomain, placeholder: "e.g. Payments operations",
      oninput: (e) => update("customDomain")(e.target.value),
    }),
    "Used as the checklist title. Controls come from a generic risk and control template.",
  );
  const customFrameworkField = field(
    "Framework name",
    h("input", {
      class: "input", value: s.customFramework, placeholder: "e.g. PCI DSS 4.0, NIST SP 800-53",
      oninput: (e) => update("customFramework")(e.target.value),
    }),
    "Adds an empty reference column to the exports for you to map controls.",
  );
  customDomainField.hidden = s.domain !== "Custom";
  customFrameworkField.hidden = s.framework !== "Custom";

  const countValue = h("span", { class: "range-value" }, String(s.count));
  const countId = nextId("f");

  sidebar.replaceChildren(
    h("h2", null, "Checklist settings"),
    h("h3", { class: "sidebar-section" }, "Scope"),
    field("Risk domain", select(Object.keys(L.DOMAINS), s.domain, update("domain")),
      "Each domain has its own curated control template. Custom uses a generic template."),
    customDomainField,
    field("Framework (optional)", select(L.FRAMEWORK_OPTIONS, s.framework, update("framework")),
      "Shows the matching control reference for each item and favours controls that map to it."),
    customFrameworkField,
    h("h3", { class: "sidebar-section" }, "Tailoring"),
    field(
      "Company size / context (optional)",
      h("textarea", {
        class: "input", value: s.context,
        placeholder: "e.g. 400-person SaaS company on AWS, processing customer PII, using third-party AI vendors",
        oninput: (e) => update("context")(e.target.value),
      }),
      "Shown on the checklist. Controls that mention your context terms are favoured when trimming.",
    ),
    h("div", { class: "field" },
      h("label", { for: countId }, "Number of checklist items"),
      h("div", { class: "range-row" },
        h("input", {
          id: countId, type: "range", min: 10, max: 50, step: 1, value: s.count,
          oninput: (e) => {
            countValue.textContent = e.target.value;
            update("count")(Number(e.target.value));
          },
        }),
        countValue),
      h("span", { class: "help" }, "Every category keeps at least one control; higher-priority controls fill the rest."),
    ),
    h("p", { class: "caption" }, "Templates are curated starting points. Tailor the output to your organisation."),
  );
}

let templateCard;
let resultArea;

function renderDomainMain() {
  templateCard = h("div");
  resultArea = h("div");
  main.replaceChildren(
    h("div", { class: "page-head" },
      h("h1", null, "Domain risk checklist"),
      h("p", { class: "muted" },
        "Generate a control checklist for a risk domain, with framework references, " +
        "test steps and example audit evidence for each control.")),
    templateCard,
    h("div", null,
      h("button", { class: "btn btn-primary", type: "button", onclick: generateDomain },
        icon("sparkle"), "Generate checklist")),
    resultArea,
  );
  renderTemplateCard();
  renderDomainResult();
}

function renderTemplateCard() {
  const template = DATA.domains[L.DOMAINS[state.domain.settings.domain]];
  const total = template.categories.reduce((n, c) => n + c.items.length, 0);
  templateCard.replaceChildren(
    h("div", { class: "card" },
      h("div", { class: "eyebrow" }, "Selected template"),
      h("h3", null, template.name),
      h("p", null, template.description),
      h("p", { class: "caption" },
        `${total} curated controls in ${template.categories.length} categories: ` +
        template.categories.map((c) => c.name).join(", ")),
      h("p", { class: "caption" }, `Sources: ${template.references}`)),
  );
}

function generateDomain() {
  const settings = domainSettings();
  const template = DATA.domains[L.DOMAINS[settings.domain]];
  state.domain.result = L.buildResult(settings, template);
  state.domain.justGenerated = true;
  renderDomainResult();
  state.domain.justGenerated = false;
}

/** Show or hide the notice that the inputs changed since the checklist was generated. */
function updateStale() {
  const result = state.domain.result;
  const notice = resultArea?.querySelector("[data-stale]");
  if (!result || !notice) return;
  const stale = JSON.stringify(result.settings) !== JSON.stringify(domainSettings());
  notice.hidden = !stale;
  if (stale) resultArea.querySelector("[data-success]")?.remove();
}

function renderDomainResult() {
  const { result, justGenerated } = state.domain;
  if (!result) {
    resultArea.replaceChildren(alertBox("info",
      "Choose a risk domain and options in the settings panel, then select Generate checklist."));
    return;
  }
  const categories = result.categories;
  const items = categories.flatMap((c) => c.items);
  const fw = result.framework;
  const mappedFramework = Object.hasOwn(L.FRAMEWORKS, fw ?? "");

  const success = justGenerated
    ? alertBox("success",
      `Checklist generated: ${items.length} controls across ${categories.length} categories` +
      (mappedFramework ? `, mapped to ${result.frameworkLabel}.` : "."))
    : null;
  success?.setAttribute("data-success", "");
  const stale = alertBox("info",
    "The inputs have changed since this checklist was generated. Select Generate checklist to refresh it.");
  stale.setAttribute("data-stale", "");
  stale.hidden = true;

  const meta = [`Generated ${L.formatShortDateTime(result.generated)}`];
  if (result.frameworkLabel) meta.push(`Framework: ${result.frameworkLabel}`);
  if (result.context) meta.push(`Context: ${result.context}`);

  let lastMetric;
  if (mappedFramework) {
    const mapped = items.filter((i) => Object.hasOwn(i.refs, fw)).length;
    lastMetric = metric("Coverage", percent(mapped / items.length),
      `Share of these controls with a direct ${fw} reference.`);
  } else {
    lastMetric = metric("Evidence items", items.reduce((n, i) => n + i.evidence.length, 0));
  }

  const slug = `${L.slugify(result.domain)}-checklist-${L.compactDate(result.generated)}`;
  const expand = h("input", {
    type: "checkbox", checked: state.domain.expandAll,
    onchange: (e) => {
      state.domain.expandAll = e.target.checked;
      list.querySelectorAll("details").forEach((d, n) => { d.open = e.target.checked || n === 0; });
    },
  });

  const list = h("div", null, categories.map((category, n) => {
    const high = category.items.filter((i) => i.priority === "High").length;
    let label = `${n + 1}. ${category.name} · ${plural(category.items.length, "control")}`;
    if (high) label += ` · ${high} high`;
    return h("details", { class: "category", open: state.domain.expandAll || n === 0 },
      h("summary", null, label),
      h("div", { class: "category-body" },
        h("p", { class: "caption" }, category.objective),
        category.items.map((item) => renderControl(item, result))));
  }));

  resultArea.replaceChildren(h("div", { class: "stack" },
    success,
    stale,
    h("div", { class: "page-head" },
      h("h2", null, `${result.domain}: risk control checklist`),
      h("p", { class: "caption" }, meta.join(" · "))),
    h("div", { class: "metrics" },
      metric("Controls", items.length),
      metric("Categories", categories.length),
      metric("High priority", items.filter((i) => i.priority === "High").length),
      lastMetric),
    fw === "Custom"
      ? h("p", { class: "caption" },
        `No built-in mapping exists for ${result.frameworkLabel}, so the exports ` +
        "include an empty reference column for you to complete.")
      : null,
    result.matchedTerms.length
      ? h("p", { class: "caption" }, `Context terms that matched controls: ${result.matchedTerms.join(", ")}`)
      : null,
    customizationNote(),
    h("div", { class: "btn-row" },
      h("button", {
        class: "btn", type: "button",
        onclick: () => download(L.domainMarkdown(result), `${slug}.md`, "text/markdown", "Markdown checklist"),
      }, icon("doc"), "Download as Markdown"),
      h("button", {
        class: "btn", type: "button",
        onclick: () => download(L.domainCsv(result), `${slug}.csv`, "text/csv", "CSV checklist"),
      }, icon("table"), "Download as CSV")),
    h("label", { class: "switch" }, expand, "Expand all categories"),
    list,
  ));
  updateStale();
}

function renderControl(item, result) {
  const fw = result.framework;
  const badges = [h("span", { class: `badge ${PRIORITY_BADGE[item.priority]}` }, `${item.priority} priority`)];
  if (Object.hasOwn(L.FRAMEWORKS, fw ?? "")) {
    const ref = item.refs[fw];
    badges.push(ref
      ? h("span", { class: "badge badge-blue" }, `${fw} ${ref}`)
      : h("span", { class: "badge" }, `No direct ${fw} mapping`));
  }
  badges.push(h("span", { class: "badge" }, item.type), h("span", { class: "badge" }, item.frequency));

  const notes = [`Suggested owner: ${item.owner}`];
  if (fw == null && Object.keys(item.refs).length) {
    notes.push(Object.entries(item.refs).map(([n, r]) => `${n} ${r}`).join(" · "));
  }
  if (item.other) notes.push(`Also: ${item.other}`);

  return h("div", { class: "card control" },
    h("div", { class: "badges" }, h("span", { class: "item-id" }, item.id), badges),
    h("p", { class: "control-text" }, item.control),
    h("p", { class: "muted" }, h("strong", null, "Risk addressed: "), item.risk),
    h("div", { class: "two-col" },
      h("div", null, h("strong", null, "Example evidence"),
        h("ul", null, item.evidence.map((e) => h("li", null, e)))),
      h("div", null, h("strong", null, "How to test"), h("p", null, item.test))),
    h("p", { class: "caption" }, notes.flatMap((n, i) => (i ? [h("br"), n] : [n]))),
  );
}

// --------------------------------------------------------------------------- //
// Template builder page
// --------------------------------------------------------------------------- //
const READ_ONLY = new Set(["ID", "Template", "Section", "Item", "Severity", "Guidance"]);
const SEVERITY_BADGE = { High: "badge-red", Medium: "badge-orange", Low: "" };

function renderBuilderSidebar() {
  const b = state.builder;
  const f = b.form;
  const warning = h("div");
  if (b.warning) warning.append(alertBox("warning", b.warning));

  const sizeName = nextId("size");
  const form = h("form", {
    onsubmit: (e) => {
      e.preventDefault();
      generateBuilder();
    },
  },
  h("h3", { class: "sidebar-section" }, "Project"),
  field("Project name", h("input", { class: "input", value: f.project, oninput: (e) => { f.project = e.target.value; } })),
  field("Default owner", h("input", {
    class: "input", value: f.owner, placeholder: "e.g. Risk lead",
    oninput: (e) => { f.owner = e.target.value; },
  })),
  field("Start date", h("input", {
    class: "input", type: "date", value: f.start, required: true,
    onchange: (e) => { f.start = e.target.value || L.isoToday(); },
  })),
  h("h3", { class: "sidebar-section" }, "Scope"),
  h("fieldset", { class: "field fieldset" },
    h("legend", { class: "label" }, "Risk templates"),
    h("div", { class: "checks" }, DATA.templates.map((t) => h("label", { class: "check" },
      h("input", {
        type: "checkbox", checked: f.selected.includes(t.name),
        onchange: (e) => {
          f.selected = DATA.templates.map((x) => x.name)
            .filter((n) => (n === t.name ? e.target.checked : f.selected.includes(n)));
        },
      }),
      t.name))),
    h("span", { class: "help" }, "Combine as many templates as the project needs.")),
  h("fieldset", { class: "field fieldset" },
    h("legend", { class: "label" }, "Project size"),
    h("div", { class: "segmented" }, L.SIZES.map((size) => h("label", null,
      h("input", {
        type: "radio", name: sizeName, value: size, checked: f.size === size,
        onchange: () => { f.size = size; },
      }),
      size))),
    h("span", { class: "help" }, "Larger projects include additional, more rigorous controls.")),
  h("fieldset", { class: "field fieldset" },
    h("legend", { class: "label" }, "Severity levels"),
    h("div", { class: "checks" }, L.SEVERITIES.map((sev) => h("label", { class: "check" },
      h("input", {
        type: "checkbox", checked: f.severities.includes(sev),
        onchange: (e) => {
          f.severities = L.SEVERITIES.filter((s) => (s === sev ? e.target.checked : f.severities.includes(s)));
        },
      }),
      sev)))),
  field("Custom items", h("textarea", {
    class: "input", value: f.custom, placeholder: "One item per line",
    oninput: (e) => { f.custom = e.target.value; },
  }), "Added to the checklist with Medium severity."),
  h("button", { class: "btn btn-primary btn-block", type: "submit" }, icon("sparkle"), "Generate checklist"),
  warning,
  );

  sidebar.replaceChildren(
    h("h2", null, "Checklist settings"),
    form,
    h("h3", { class: "sidebar-section" }, "Display"),
    h("label", { class: "switch" },
      h("input", {
        type: "checkbox", checked: b.showGuidance,
        onchange: (e) => {
          b.showGuidance = e.target.checked;
          if (b.checklist) renderChecklistTable();
        },
      }),
      "Show guidance"),
  );
}

function generateBuilder() {
  const b = state.builder;
  const f = b.form;
  const customItems = f.custom.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  b.warning = "";
  if (!f.selected.length && !customItems.length) {
    b.warning = "Select at least one template or add a custom item.";
  } else {
    const rows = L.buildChecklist(
      DATA.templates, f.selected, f.size, f.severities, f.owner.trim(), f.start, customItems,
    );
    if (!rows.length) {
      b.warning = "No items match these settings. Try widening the filters.";
    } else {
      b.checklist = rows;
      b.project = f.project.trim() || "Untitled project";
      b.justGenerated = true;
      b.tab = "checklist";
    }
  }
  renderBuilderSidebar();
  if (!b.warning) {
    renderBuilderMain();
    b.justGenerated = false;
  }
}

let metricsArea;
let tablePanel;
let summaryPanel;

function renderBuilderMain() {
  const b = state.builder;
  const head = h("div", { class: "page-head" },
    h("h1", null, "Template builder"),
    h("p", { class: "muted" },
      "Combine curated templates into one project checklist, then track owners, " +
      "due dates and progress and export it."));

  if (!DATA.templates.length) {
    main.replaceChildren(head, alertBox("warning", "No templates found in data/. Add at least one JSON template."));
    return;
  }
  if (!b.checklist) {
    main.replaceChildren(
      head,
      alertBox("info", "Choose templates and settings in the settings panel, then select Generate checklist."),
      h("h2", null, "Available templates"),
      h("div", { class: "grid-3" }, DATA.templates.map((t) => h("div", { class: "card" },
        h("h3", null, t.name),
        h("p", null, t.description),
        h("p", { class: "caption" }, `${L.countItems(t)} items · ${t.sections.length} sections`)))),
    );
    return;
  }

  metricsArea = h("div");
  tablePanel = h("div");
  summaryPanel = h("div");
  const exportPanel = renderExportPanel();
  const panels = { checklist: tablePanel, summary: summaryPanel, export: exportPanel };
  const labels = { checklist: "Checklist", summary: "Summary", export: "Export" };
  const tabButtons = Object.keys(panels).map((key) => h("button", {
    class: "tab", type: "button", role: "tab", id: `tab-${key}`,
    "aria-controls": `panel-${key}`, "aria-selected": String(b.tab === key),
    onclick: () => selectTab(key),
  }, labels[key]));
  const selectTab = (key) => {
    b.tab = key;
    tabButtons.forEach((btn) => btn.setAttribute("aria-selected", String(btn.id === `tab-${key}`)));
    for (const [k, panel] of Object.entries(panels)) panel.hidden = k !== key;
    if (key === "summary") renderSummary();
  };
  for (const [key, panel] of Object.entries(panels)) {
    panel.className = "tab-panel";
    panel.id = `panel-${key}`;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", `tab-${key}`);
  }

  main.replaceChildren(
    head,
    b.justGenerated ? alertBox("success", `Checklist generated: ${b.checklist.length} items ready to track.`) : null,
    h("h2", null, b.project),
    metricsArea,
    customizationNote(),
    h("div", null, h("div", { class: "tabs", role: "tablist" }, tabButtons), tablePanel, summaryPanel, exportPanel),
  );
  renderChecklistTable();
  updateBuilderMetrics();
  selectTab(b.tab);
}

function updateBuilderMetrics() {
  const rows = state.builder.checklist;
  const total = rows.length;
  const done = rows.filter((r) => r.Done).length;
  const openHigh = rows.filter((r) => r.Severity === "High" && !r.Done).length;
  metricsArea.replaceChildren(
    h("div", { class: "metrics" },
      metric("Total items", total),
      metric("Completed", `${done} / ${total}`),
      metric("Open high-severity", openHigh),
      metric("Progress", percent(done / total))),
    h("div", { class: "progress", style: "margin-top:12px", role: "progressbar",
      "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round((done / total) * 100)),
      "aria-label": "Checklist progress" },
    h("span", { style: `width:${(done / total) * 100}%` })),
  );
}

function renderChecklistTable() {
  const b = state.builder;
  const columns = L.COLUMNS.filter((c) => b.showGuidance || c !== "Guidance");
  const body = b.checklist.map((row) => {
    const tr = h("tr", { class: row.Done ? "done" : "" });
    tr.append(...columns.map((c) => {
      const label = `${c} for ${row.ID}`;
      if (c === "Done") {
        return h("td", { class: "center" }, h("input", {
          type: "checkbox", checked: row.Done, "aria-label": `Done: ${row.ID}`,
          onchange: (e) => {
            row.Done = e.target.checked;
            tr.className = row.Done ? "done" : "";
            updateBuilderMetrics();
          },
        }));
      }
      if (c === "Severity") {
        return h("td", null, h("span", { class: `badge ${SEVERITY_BADGE[row.Severity]}` }, row.Severity));
      }
      if (READ_ONLY.has(c)) {
        const cls = c === "Item" || c === "Guidance" ? "wide" : c === "ID" ? "nowrap" : "mid";
        return h("td", { class: cls }, row[c]);
      }
      if (c === "Due date") {
        return h("td", null, h("input", {
          class: "cell-input", type: "date", value: row[c] ?? "", "aria-label": label,
          onchange: (e) => { row[c] = e.target.value || null; },
        }));
      }
      return h("td", { class: c === "Notes" ? "mid" : "" }, h("input", {
        class: "cell-input", value: row[c] ?? "", "aria-label": label,
        oninput: (e) => { row[c] = e.target.value; },
      }));
    }));
    return tr;
  });
  tablePanel.replaceChildren(
    h("div", { class: "table-wrap" },
      h("table", { class: "checklist" },
        h("thead", null, h("tr", null, columns.map((c) => h("th", null, c)))),
        h("tbody", null, body))),
    h("p", { class: "caption" }, "Tick items as they are addressed and fill in owners, dates and notes."),
  );
}

function renderSummary() {
  const rows = state.builder.checklist;
  const severity = L.severityBySection(rows);
  const progress = L.progressBySection(rows);
  summaryPanel.replaceChildren(h("div", { class: "summary-grid" },
    h("div", null,
      h("h3", { class: "table-title" }, "Items by section and severity"),
      h("div", { class: "table-wrap" }, h("table", null,
        h("thead", null, h("tr", null, h("th", null, "Section"),
          [...L.SEVERITIES, "Total"].map((s) => h("th", { class: "num" }, s)))),
        h("tbody", null, severity.map((r) => h("tr", null, h("td", null, r.section),
          [...L.SEVERITIES, "Total"].map((s) => h("td", { class: "num" }, String(r[s]))))))))),
    h("div", null,
      h("h3", { class: "table-title" }, "Completion by section"),
      h("div", { class: "table-wrap" }, h("table", null,
        h("thead", null, h("tr", null, h("th", null, "Section"),
          h("th", { class: "num" }, "Items"), h("th", { class: "num" }, "Done"), h("th", null, "Progress"))),
        h("tbody", null, progress.map((r) => h("tr", null,
          h("td", null, r.section),
          h("td", { class: "num" }, String(r.items)),
          h("td", { class: "num" }, String(r.done)),
          h("td", null, h("div", { class: "progress-cell" },
            h("div", { class: "progress" }, h("span", { style: `width:${r.progress * 100}%` })),
            h("span", { class: "caption" }, percent(r.progress))))))))))),
  );
}

function renderExportPanel() {
  const b = state.builder;
  const slug = () => L.slugify(b.project);
  return h("div", null,
    h("p", null, "Download the checklist, including your edits."),
    h("div", { class: "btn-row" },
      h("button", {
        class: "btn", type: "button",
        onclick: () => download(L.checklistXlsx(b.checklist), `${slug()}-risk-checklist.xlsx`,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Excel checklist"),
      }, icon("table"), "Excel (.xlsx)"),
      h("button", {
        class: "btn", type: "button",
        onclick: () => download(L.checklistCsv(b.checklist), `${slug()}-risk-checklist.csv`, "text/csv", "CSV checklist"),
      }, icon("download"), "CSV (.csv)"),
      h("button", {
        class: "btn", type: "button",
        onclick: () => download(L.checklistMarkdown(b.checklist, b.project), `${slug()}-risk-checklist.md`,
          "text/markdown", "Markdown checklist"),
      }, icon("doc"), "Markdown (.md)")),
  );
}

// --------------------------------------------------------------------------- //
// Routing
// --------------------------------------------------------------------------- //
const PAGES = {
  domain: { title: "Domain checklist", sidebar: renderDomainSidebar, main: renderDomainMain },
  builder: { title: "Template builder", sidebar: renderBuilderSidebar, main: renderBuilderMain },
};

function route() {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const key = path === "/template-builder" ? "builder" : "domain";
  document.querySelectorAll(".nav a").forEach((a) => {
    if (a.dataset.page === key) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  document.title = `${PAGES[key].title} · Risk Checklist Generator`;
  PAGES[key].sidebar();
  PAGES[key].main();
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-link]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (a.pathname !== location.pathname) history.pushState(null, "", a.pathname);
  route();
  window.scrollTo(0, 0);
});
window.addEventListener("popstate", route);

async function start() {
  try {
    const response = await fetch("/data/templates.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    DATA = await response.json();
  } catch (error) {
    main.replaceChildren(alertBox("warning", "The checklist templates could not be loaded.", String(error.message)));
    return;
  }
  state.builder.form = {
    project: "New project",
    owner: "",
    start: L.isoToday(),
    selected: DATA.templates.slice(0, 1).map((t) => t.name),
    size: "Medium",
    severities: [...L.SEVERITIES],
    custom: "",
  };
  route();
}

start();
