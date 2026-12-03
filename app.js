"use strict";

const state = {
  catalog: null,
  country: null,
  data: null,
  cache: new Map(),
  editionsByCountry: new Map(),
  currentVariable: null,
  activeVintages: new Set(),
  request: 0,
  chart: null,
  toastTimer: null,
};

const elements = {};
const assetLabels = {
  "informe.pdf": "Informe PDF",
  "datos.xlsx": "Base Excel",
  "series.png": "Gráfico de series",
  "errores.png": "Gráfico de errores",
};

document.addEventListener("DOMContentLoaded", boot);

async function boot() {
  [
    "countryButtons", "countryStatus", "dashboard", "releaseInfo", "releaseReport", "releaseDate",
    "varSelect", "vintageToggles", "btnAll", "btnNone", "btnReset", "btnCsv", "btnDownload",
    "btnShare", "mainChart", "chartSubtitle", "dataTableContainer", "methodologyText",
    "countryNote", "sourceTable", "sourceList", "assetLinks", "seriesNote", "forecastLegend", "toast",
  ].forEach((id) => { elements[id] = document.getElementById(id); });

  try {
    state.catalog = await fetchJson("data/catalog.json");
    renderCountryButtons();
    bindControls();
    await openRoute();
  } catch (error) {
    setStatus("No se pudo cargar el catálogo. Recarga la página para intentar de nuevo.", "error");
    console.error(error);
  }
}

async function fetchJson(path) {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) throw new Error(path + " (" + response.status + ")");
  return response.json();
}

function countryPath(id, file) {
  return "data/" + id + "/" + file;
}

function slug(text) {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function getCountryData(country) {
  if (state.cache.has(country.id)) return state.cache.get(country.id);

  const [dataset, manifest] = await Promise.all([
    fetchJson(countryPath(country.id, "forecasts.json")),
    fetchJson(countryPath(country.id, "source_manifest.json")),
  ]);
  const aliases = new Map(Object.entries(country.indicators).map(([id, key]) => [key, id]));
  const variableIds = new Map(Object.keys(dataset.actual).map((key) => [
    key, aliases.get(key) || slug(dataset.meta.variables[key].label),
  ]));
  const editions = [...manifest.sources].sort((a, b) => a.publicationDate.localeCompare(b.publicationDate));
  const palette = state.catalog.palette;
  const vintages = Object.fromEntries(editions.map(({ vintage }, index) => {
    const age = editions.length - index - 1;
    const color = age === 0 ? palette.latest : palette.previous[(age - 1) % palette.previous.length];
    return [vintage, { ...dataset.vintages[vintage], color, ranges: dataset.vintages[vintage].ranges || {} }];
  }));
  const data = { ...dataset, vintages, manifest, variableIds };
  state.cache.set(country.id, data);
  return data;
}

function renderCountryButtons() {
  for (const country of state.catalog.countries) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "country-button";
    button.dataset.country = country.id;
    button.setAttribute("aria-controls", "dashboard");
    button.setAttribute("aria-pressed", "false");
    button.textContent = country.shortLabel ?? country.label;
    button.addEventListener("click", () => {
      const isCurrent = state.country?.id === country.id;
      if (isCurrent && !elements.dashboard.inert) return;
      const sharedIndicator = Object.entries(state.country?.indicators || {})
        .find(([, key]) => key === state.currentVariable)?.[0];
      // Solo trasladamos identificadores declarados como equivalentes.
      const indicator = isCurrent ? state.currentVariable : country.indicators[sharedIndicator] ? sharedIndicator : undefined;
      selectCountry(country, {
        indicator,
        editions: state.editionsByCountry.get(country.id),
        mode: isCurrent ? "replace" : "push",
      });
    });
    elements.countryButtons.append(button);
  }
}

function bindControls() {
  window.addEventListener("popstate", openRoute);
  elements.varSelect.addEventListener("change", () => {
    state.currentVariable = elements.varSelect.value;
    writeUrlState();
    render();
  });
  elements.btnAll.addEventListener("click", () => setVintages(Object.keys(state.data.vintages)));
  elements.btnNone.addEventListener("click", () => setVintages([]));
  elements.btnReset.addEventListener("click", () => {
    state.currentVariable = defaultVariable();
    elements.varSelect.value = state.currentVariable;
    setVintages(Object.keys(state.data.vintages));
  });
  elements.btnCsv.addEventListener("click", downloadCsv);
  elements.btnDownload.addEventListener("click", downloadPng);
  elements.btnShare.addEventListener("click", copyShareLink);
}

function openRoute() {
  const query = new URLSearchParams(location.search);
  const legacy = new URLSearchParams(location.hash.slice(1));
  const requested = query.get("pais") || state.catalog.defaultCountry;
  const country = state.catalog.countries.find((entry) => entry.id === requested)
    || state.catalog.countries.find((entry) => entry.id === state.catalog.defaultCountry);
  const editions = query.get("ediciones") ?? query.get("vintages") ?? legacy.get("vintages");
  return selectCountry(country, {
    indicator: query.get("indicador") ?? query.get("var") ?? legacy.get("var"),
    editions: editions === null ? undefined : editions.split(",").filter(Boolean),
    mode: "replace",
  });
}

async function selectCountry(country, { indicator, editions, mode }) {
  const request = ++state.request;
  setStatus("Cargando " + country.label + "…", "loading");
  elements.dashboard.inert = true;
  try {
    const data = await getCountryData(country);
    if (request !== state.request) return;

    state.country = country;
    state.data = data;
    state.currentVariable = [...data.variableIds].find(([key, id]) => indicator === id || indicator === key)?.[0]
      || defaultVariable();
    const names = Object.keys(data.vintages);
    state.activeVintages = new Set(editions === undefined ? names : names.filter((name) => editions.includes(name)));
    state.editionsByCountry.set(country.id, [...state.activeVintages]);
    updateCountryView();
    render();
    writeUrlState(mode);
    setStatus("Mostrando " + country.label + ".", "ready");
  } catch (error) {
    if (request !== state.request) return;
    setStatus("No se pudo cargar " + country.label + ". Selecciona el país para reintentar.", "error");
    console.error(error);
  } finally {
    if (request === state.request) elements.dashboard.inert = false;
  }
}

function setStatus(message, kind) {
  elements.countryStatus.textContent = message;
  elements.countryStatus.dataset.kind = kind;
  elements.dashboard.setAttribute("aria-busy", String(kind === "loading"));
}

function defaultVariable() {
  return state.country.indicators[state.catalog.defaultIndicator] || Object.keys(state.data.actual)[0];
}

function updateCountryView() {
  const { country, data } = state;
  document.title = country.label + " | Historia y pronósticos del FMI";
  for (const button of elements.countryButtons.children) {
    button.setAttribute("aria-pressed", String(button.dataset.country === country.id));
  }
  elements.releaseReport.textContent = data.meta.latestReport;
  elements.releaseDate.textContent = formatMonth(data.meta.updatedAt) + " · histórico hasta " + formatPeriod(data.meta.actualThrough);
  elements.releaseInfo.hidden = false;
  elements.methodologyText.textContent = data.meta.actualMethodology || "";
  elements.countryNote.textContent = country.note || "";
  elements.countryNote.hidden = !country.note;
  elements.sourceTable.textContent = data.manifest.table || "";
  elements.sourceTable.hidden = !data.manifest.table;

  elements.varSelect.replaceChildren(...Object.keys(data.actual).map((key) => new Option(getVariableMeta(key).label, key)));
  elements.varSelect.value = state.currentVariable;
  elements.vintageToggles.replaceChildren();
  Object.entries(data.vintages).forEach(([name, vintage]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "vintage-button";
    button.dataset.vintage = name;
    button.textContent = name;
    button.style.setProperty("--vintage", vintage.color);
    button.addEventListener("click", () => toggleVintage(name));
    elements.vintageToggles.append(button);
  });
  syncVintageButtons();
  renderSources();
  elements.dashboard.hidden = false;
}

function getVariableMeta(key = state.currentVariable) {
  return state.data.meta.variables[key];
}

function writeUrlState(mode = "replace") {
  const url = new URL(location.href);
  url.searchParams.delete("var");
  url.searchParams.delete("vintages");
  url.searchParams.set("pais", state.country.id);
  url.searchParams.set("indicador", state.data.variableIds.get(state.currentVariable));
  if (state.activeVintages.size === Object.keys(state.data.vintages).length) {
    url.searchParams.delete("ediciones");
  } else {
    url.searchParams.set("ediciones", [...state.activeVintages].join(","));
  }
  const legacy = new URLSearchParams(url.hash.slice(1));
  if (legacy.has("var") || legacy.has("vintages")) url.hash = "";
  if (url.href !== location.href) {
    if (mode === "push") history.pushState(null, "", url);
    else history.replaceState(null, "", url);
  }
}

function toggleVintage(name) {
  const next = new Set(state.activeVintages);
  if (next.has(name)) next.delete(name);
  else next.add(name);
  setVintages(next);
}

function setVintages(names) {
  state.activeVintages = new Set(names);
  state.editionsByCountry.set(state.country.id, [...names]);
  syncVintageButtons();
  writeUrlState();
  render();
}

function syncVintageButtons() {
  for (const button of elements.vintageToggles.children) {
    button.setAttribute("aria-pressed", String(state.activeVintages.has(button.dataset.vintage)));
  }
}

function render() {
  const actualSeries = state.data.actual[state.currentVariable] || {};
  const years = collectYears(actualSeries);
  renderDataTable(actualSeries, years);
  const chartAvailable = typeof Chart === "function";
  elements.mainChart.parentElement.hidden = !chartAvailable;
  elements.forecastLegend.hidden = !chartAvailable || years.at(-1) <= lastYear(actualSeries);
  elements.btnDownload.disabled = !chartAvailable;
  if (chartAvailable) renderChart(actualSeries, years);

  const variableMeta = getVariableMeta();
  const count = state.activeVintages.size;
  const editions = count === 1 ? "1 edición seleccionada" : `${count} ediciones seleccionadas`;
  elements.chartSubtitle.textContent = `${state.country.label} · ${variableMeta.unit} · ${editions}`;
  const hasRanges = [...state.activeVintages].some((name) => state.data.vintages[name].ranges[state.currentVariable]);
  const note = hasRanges
    ? "El gráfico usa el punto medio de los intervalos publicados. Consulta los límites en la tabla."
    : variableMeta.note || "";
  elements.seriesNote.textContent = chartAvailable ? note : "El gráfico no está disponible. Puedes consultar la tabla o descargar el CSV.";
  elements.seriesNote.hidden = !elements.seriesNote.textContent;
  elements.mainChart.setAttribute(
    "aria-label",
    `${variableMeta.label}: serie histórica/estimada y ${state.activeVintages.size} vintages de pronóstico.`,
  );
}

function collectYears(actualSeries) {
  const years = new Set(Object.keys(actualSeries).map(Number));
  Object.entries(state.data.vintages).forEach(([name, vintage]) => {
    if (!state.activeVintages.has(name)) return;
    Object.keys(vintage.data[state.currentVariable] || {}).forEach((year) => years.add(Number(year)));
  });
  return [...years].sort((a, b) => a - b);
}

function lastYear(series) {
  const years = Object.keys(series).map(Number).filter((year) => Number.isFinite(series[year]));
  return years.length ? Math.max(...years) : null;
}

function renderChart(actualSeries, years) {
  if (state.chart) state.chart.destroy();
  const datasets = [{
    label: state.data.meta.actualLabel || "Histórico / estimado",
    data: years.map((year) => actualSeries[year] ?? null),
    borderColor: "#071b2a",
    backgroundColor: "#071b2a",
    borderWidth: 3,
    pointRadius: 4,
    pointHoverRadius: 6,
    tension: 0.15,
    spanGaps: false,
    order: 0,
  }];

  Object.entries(state.data.vintages).forEach(([name, vintage]) => {
    if (!state.activeVintages.has(name)) return;
    const forecastSeries = vintage.data[state.currentVariable];
    if (!forecastSeries) return;
    const isLatest = name === state.data.meta.latestVintage;
    datasets.push({
      label: `Pron. ${name}`,
      vintage: name,
      data: years.map((year) => forecastSeries[year] ?? null),
      publishedRanges: vintage.ranges[state.currentVariable] || {},
      borderColor: vintage.color,
      backgroundColor: vintage.color,
      borderWidth: isLatest ? 3.8 : 1.8,
      borderDash: isLatest ? [10, 4] : [5, 4],
      pointRadius: isLatest ? 4 : 2,
      pointHoverRadius: 6,
      tension: 0.15,
      spanGaps: false,
      order: isLatest ? -1 : 1,
    });
  });

  const actualYear = lastYear(actualSeries);
  const annotations = {};
  if (actualYear !== null && years.at(-1) > actualYear) {
    annotations.forecastZone = {
      type: "box",
      xMin: formatPeriod(actualYear),
      xMax: formatPeriod(years.at(-1)),
      backgroundColor: "rgba(23, 93, 141, 0.065)",
      borderWidth: 0,
      drawTime: "beforeDatasetsDraw",
    };
    annotations.lastActual = {
      type: "line",
      xMin: formatPeriod(actualYear),
      xMax: formatPeriod(actualYear),
      borderColor: "rgba(63, 82, 100, 0.72)",
      borderWidth: 1,
      borderDash: [4, 4],
    };
  }

  const meta = getVariableMeta();
  state.chart = new Chart(elements.mainChart.getContext("2d"), {
    type: "line",
    data: { labels: years.map(formatPeriod), datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        title: { display: true, text: `${state.country.label} · ${meta.label}`, color: "#0b253a", font: { size: 16, weight: "700" }, padding: { bottom: 16 } },
        legend: {
          position: "bottom",
          labels: { usePointStyle: true, pointStyle: "line", padding: 15, color: "#3f5264", font: { size: 11 }, sort: (a, b) => a.datasetIndex - b.datasetIndex },
          onClick: (_event, item) => {
            const { vintage } = datasets[item.datasetIndex];
            if (vintage) toggleVintage(vintage);
          },
        },
        tooltip: {
          backgroundColor: "rgba(7, 27, 42, 0.96)",
          padding: 12,
          cornerRadius: 9,
          filter: (context) => context.raw !== null && context.raw !== undefined,
          callbacks: {
            label: (context) => {
              const bounds = context.dataset.publishedRanges?.[years[context.dataIndex]];
              const value = bounds ? formatRange(bounds, meta) : formatValue(context.raw, meta);
              return `  ${context.dataset.label}: ${value}`;
            },
          },
        },
        annotation: { annotations },
      },
      scales: {
        x: { grid: { color: "rgba(7,27,42,0.055)" }, ticks: { color: "#66788a", maxRotation: 0, autoSkipPadding: 10 } },
        y: { grid: { color: "rgba(7,27,42,0.075)" }, ticks: { color: "#66788a", callback: (value) => formatCompact(value, meta) }, title: { display: true, text: meta.unit, color: "#66788a" } },
      },
    },
  });
}

function renderDataTable(actualSeries, years) {
  const meta = getVariableMeta();
  const table = document.createElement("table");
  const head = document.createElement("thead");
  const headerRow = document.createElement("tr");
  ["Serie", ...years.map(formatPeriod)].forEach((label) => {
    const th = document.createElement("th");
    th.textContent = label;
    headerRow.append(th);
  });
  head.append(headerRow);
  table.append(head);

  const body = document.createElement("tbody");
  body.append(buildDataRow(state.data.meta.actualLabel || "Histórico / estimado", years, actualSeries, meta, "#071b2a", true));
  Object.entries(state.data.vintages).forEach(([name, vintage]) => {
    if (!state.activeVintages.has(name) || !vintage.data[state.currentVariable]) return;
    body.append(buildDataRow(`Pron. ${name}`, years, vintage.data[state.currentVariable], meta, vintage.color, false, vintage.ranges[state.currentVariable]));
  });
  table.append(body);

  elements.dataTableContainer.replaceChildren(table);
  if (state.activeVintages.size === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-cell";
    empty.textContent = "Selecciona una edición para compararla con el histórico.";
    elements.dataTableContainer.append(empty);
  }
}

function buildDataRow(label, years, series, meta, color, isActual, ranges = {}) {
  const row = document.createElement("tr");
  if (isActual) row.className = "actual-row";
  const labelCell = document.createElement("th");
  labelCell.scope = "row";
  labelCell.textContent = label;
  labelCell.style.color = color;
  row.append(labelCell);
  years.forEach((year) => {
    const cell = document.createElement("td");
    const value = series[year];
    const bounds = ranges[year];
    cell.textContent = bounds ? formatRange(bounds, meta, false) : Number.isFinite(value) ? formatValue(value, meta, false) : "";
    if (isActual) {
      cell.title = historicalSource(year);
    }
    if (year > state.data.meta.actualThrough) cell.classList.add("forecast-zone-cell");
    row.append(cell);
  });
  return row;
}

function historicalSource(year) {
  const references = state.data.meta.actualSourceByYear || {};
  const reference = references[state.currentVariable]?.[year];
  if (reference) {
    return reference.page ? `${reference.source} · pág. PDF ${reference.page}` : `${reference.source} · ${reference.indicator}`;
  }
  for (const [period, vintage] of Object.entries(references)) {
    if (typeof vintage !== "string") continue;
    const [first, last = first] = period.split("-").map(Number);
    if (year >= first && year <= last) return vintage;
  }
  return "";
}

function renderSources() {
  const fragment = document.createDocumentFragment();
  const { country } = state;
  const archive = country.repository && country.revision
    ? `${country.repository}/blob/${country.revision}/`
    : undefined;
  const { sources, supplementarySources = [] } = state.data.manifest;
  [...sources, ...supplementarySources].forEach((source) => {
    const link = document.createElement("a");
    link.className = "source-item";
    const url = new URL(source.url || source.file, archive);
    const pages = source.pages || (source.tablePageIndex === undefined ? [] : [source.tablePageIndex + 1]);
    if (pages.length) url.hash = `page=${pages[0]}`;
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    const title = document.createElement("strong");
    title.textContent = source.report;
    const subtitle = document.createElement("span");
    subtitle.textContent = source.vintage
      ? [source.vintage, pages.length ? `pág. PDF ${pages.join("–")}` : source.section].filter(Boolean).join(" · ")
      : source.columnNote || source.publicationDate;
    link.append(title, subtitle);
    fragment.append(link);
  });
  elements.sourceList.replaceChildren(fragment);
  elements.assetLinks.replaceChildren(...Object.keys(country.imports).map((file) => {
    const link = document.createElement("a");
    link.href = countryPath(country.id, file);
    link.textContent = assetLabels[file];
    return link;
  }));
  elements.assetLinks.hidden = !elements.assetLinks.childElementCount;
}

function formatValue(value, meta = getVariableMeta(), includeUnit = true) {
  if (!Number.isFinite(Number(value))) return "—";
  const decimals = Number(meta.decimals ?? 1);
  const formatted = Number(value).toLocaleString(state.country.locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return includeUnit && meta.unit ? `${formatted} ${meta.unit}` : formatted;
}

function formatRange(bounds, meta, includeUnit = true) {
  const interval = bounds.map((value) => formatValue(value, meta, false)).join("–");
  return includeUnit ? `${interval} ${meta.unit}` : interval;
}

function formatCompact(value, meta = getVariableMeta()) {
  const decimals = Math.abs(Number(value)) >= 1000 ? 0 : Number(meta.decimals ?? 1);
  return Number(value).toLocaleString(state.country.locale, { maximumFractionDigits: decimals });
}

function formatPeriod(year) {
  return state.country.fiscalYears ? `${year - 1}/${String(year).slice(-2)}` : String(year);
}

function formatMonth(isoDate) {
  if (!isoDate) return "fecha no disponible";
  const date = new Date(`${isoDate.slice(0, 7)}-01T00:00:00Z`);
  return new Intl.DateTimeFormat(state.country.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function downloadPng() {
  if (!state.chart) return;
  const link = document.createElement("a");
  const safeName = state.data.variableIds.get(state.currentVariable);
  link.href = state.chart.toBase64Image("image/png", 1);
  link.download = `FMI_${state.country.id}_${safeName}.png`;
  link.click();
  showToast("PNG generado.");
}

function downloadCsv() {
  const years = collectYears(state.data.actual[state.currentVariable]);
  const rows = [["Serie", ...years.map(formatPeriod)]];
  rows.push([state.data.meta.actualLabel || "Histórico / estimado", ...years.map((year) => state.data.actual[state.currentVariable][year] ?? "")]);
  Object.entries(state.data.vintages).forEach(([name, vintage]) => {
    if (!state.activeVintages.has(name)) return;
    const series = vintage.data[state.currentVariable] || {};
    const ranges = vintage.ranges[state.currentVariable] || {};
    rows.push([`Pron. ${name}`, ...years.map((year) => ranges[year] ? `[${ranges[year].join(",")}]` : series[year] ?? "")]);
  });
  const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `FMI_${state.country.id}_${state.data.variableIds.get(state.currentVariable)}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  showToast("CSV generado.");
}

function csvEscape(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

async function copyShareLink() {
  writeUrlState();
  try {
    await navigator.clipboard.writeText(window.location.href);
    showToast("Enlace copiado al portapapeles.");
  } catch {
    window.prompt("Copia este enlace:", window.location.href);
  }
}

function showToast(message) {
  window.clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  state.toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 2200);
}
