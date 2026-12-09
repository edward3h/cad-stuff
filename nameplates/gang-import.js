/**
 * Gang import for the nameplate generator.
 *
 * Adds a "Gang import" panel to the web-openscad-editor page. It fetches a gang from the Munda
 * Manager API, lists its fighters, renders a nameplate for each ticked fighter with its own copy
 * of the editor's worker, and downloads the STL files as a zip.
 *
 * The functions up to "browser UI" are pure and are tested under Node (tests/). Everything below
 * runs only in a browser. See docs/superpowers/specs/2026-12-09-gang-import-design.md.
 */

const API_BASE = "https://www.mundamanager.com/api/gangs/";
const CHOICES_KEY = "gang-import.choices.v1";
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

// ── gang id and data ────────────────────────────────────────────────

/** Extract the gang UUID from a Munda Manager URL or a bare ID. Returns null if there is none. */
export function parseGangId(input) {
    const match = UUID_PATTERN.exec(String(input ?? ""));
    return match ? match[0].toLowerCase() : null;
}

/** Turn the API response into {name, fighters: [{id, name, type, include}]}. */
export function parseGang(data) {
    if (!data || !Array.isArray(data.fighters)) {
        throw new Error("The response contained no fighters list.");
    }
    return {
        name: data.gang?.name || "gang",
        fighters: data.fighters.map((f) => ({
            id: String(f.id),
            name: String(f.name || "").trim() || String(f.type || "Fighter"),
            type: String(f.type || ""),
            // Fighters who are out of action, and vehicles, are listed but not ticked.
            include: !(f.killed || f.retired || f.enslaved || f.captured || f.is_vehicle),
        })),
    };
}

/** Fetch and parse a gang. Throws an Error with a message suitable for showing to the user. */
export async function fetchGang(id, fetchFn = globalThis.fetch) {
    let response;
    try {
        response = await fetchFn(`${API_BASE}${id}/data`);
    } catch (e) {
        throw new Error("Could not reach Munda Manager. Check your connection and try again.");
    }
    if (response.status === 404) {
        throw new Error("Gang not found. Check the link, and that the gang is not hidden.");
    }
    if (response.status === 429) {
        throw new Error("Munda Manager is limiting requests (10 a minute). Wait a minute and try again.");
    }
    if (!response.ok) {
        throw new Error(`Munda Manager returned an error (${response.status}).`);
    }
    return parseGang(await response.json());
}

// ── file names ──────────────────────────────────────────────────────

/** Make text safe to use as a file name (without extension). */
export function safeFileName(text) {
    const cleaned = String(text ?? "")
        .replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 100)
        .trim();
    return cleaned === "" || /^\.+$/.test(cleaned) ? "nameplate" : cleaned;
}

/** Add " (2)", " (3)" ... to names that repeat, ignoring case. */
export function uniqueNames(names) {
    const used = new Set();
    return names.map((name) => {
        let candidate = name;
        let n = 1;
        while (used.has(candidate.toLowerCase())) {
            n += 1;
            candidate = `${name} (${n})`;
        }
        used.add(candidate.toLowerCase());
        return candidate;
    });
}

/**
 * Evaluate the model's export-file-stem rule ({js, fixed}) for the given parameters.
 * Falls back to `fallback` when there is no usable rule.
 */
export function exportStem(rule, params, fallback) {
    if (!rule) {
        return fallback;
    }
    if (rule.js != null) {
        try {
            const names = Object.keys(params).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
            const value = new Function(...names, "return " + rule.js)(...names.map((n) => params[n]));
            if (value != null && String(value) !== "") {
                return String(value);
            }
        } catch (e) {
            // fall through to the fixed value
        }
    }
    if (rule.fixed != null && String(rule.fixed) !== "") {
        return String(rule.fixed);
    }
    return fallback;
}

// ── remembered choices ──────────────────────────────────────────────

/** Load {fighterId: {text?, base?}} from storage. */
export function loadChoices(storage) {
    try {
        const parsed = JSON.parse(storage.getItem(CHOICES_KEY) || "{}");
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
        return {};
    }
}

/** Remember a fighter's edited text and/or base size. An empty choice forgets the fighter. */
export function saveChoice(storage, fighterId, choice) {
    const choices = loadChoices(storage);
    const clean = {};
    if (typeof choice.text === "string" && choice.text !== "") {
        clean.text = choice.text;
    }
    if (typeof choice.base === "string" && choice.base !== "") {
        clean.base = choice.base;
    }
    if (Object.keys(clean).length === 0) {
        delete choices[fighterId];
    } else {
        choices[fighterId] = clean;
    }
    try {
        storage.setItem(CHOICES_KEY, JSON.stringify(choices));
    } catch (e) {
        console.warn("Could not save gang import choices", e);
    }
}

/** Build table rows from fighters. base "" means "same as the sidebar". */
export function applyChoices(fighters, choices) {
    return fighters.map((f) => {
        const choice = choices[f.id] || {};
        return { ...f, text: choice.text ?? f.name, base: choice.base ?? "" };
    });
}

// ── zip ─────────────────────────────────────────────────────────────

const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[n] = c >>> 0;
    }
    return table;
})();

function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
        crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

/** Build an uncompressed zip from [{name, data: Uint8Array}]. */
export function buildZip(files) {
    const encoder = new TextEncoder();
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((Math.max(now.getFullYear(), 1980) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

    const entries = files.map((f) => {
        const name = encoder.encode(f.name);
        return { name, data: f.data, crc: crc32(f.data) };
    });

    let size = 22;
    for (const e of entries) {
        size += 30 + e.name.length + e.data.length + 46 + e.name.length;
    }
    const out = new Uint8Array(size);
    const view = new DataView(out.buffer);
    let pos = 0;
    const u16 = (v) => {
        view.setUint16(pos, v, true);
        pos += 2;
    };
    const u32 = (v) => {
        view.setUint32(pos, v, true);
        pos += 4;
    };
    const bytes = (b) => {
        out.set(b, pos);
        pos += b.length;
    };

    for (const e of entries) {
        e.offset = pos;
        u32(0x04034b50);
        u16(20); // version needed
        u16(0x0800); // flags: UTF-8 names
        u16(0); // stored
        u16(dosTime);
        u16(dosDate);
        u32(e.crc);
        u32(e.data.length);
        u32(e.data.length);
        u16(e.name.length);
        u16(0);
        bytes(e.name);
        bytes(e.data);
    }
    const centralStart = pos;
    for (const e of entries) {
        u32(0x02014b50);
        u16(20); // version made by
        u16(20); // version needed
        u16(0x0800);
        u16(0);
        u16(dosTime);
        u16(dosDate);
        u32(e.crc);
        u32(e.data.length);
        u32(e.data.length);
        u16(e.name.length);
        u16(0); // extra
        u16(0); // comment
        u16(0); // disk
        u16(0); // internal attributes
        u32(0); // external attributes
        u32(e.offset);
        bytes(e.name);
    }
    const centralSize = pos - centralStart;
    u32(0x06054b50);
    u16(0);
    u16(0);
    u16(entries.length);
    u16(entries.length);
    u32(centralSize);
    u32(centralStart);
    u16(0);
    return out;
}

// ── sidebar settings and rendering ──────────────────────────────────

/**
 * The editor keeps the changed parameters in the page hash (URL-encoded base64 of a JSON
 * object). Overlay them on the defaults to get the sidebar's current settings.
 */
export function readSidebarParams(defaults, hash) {
    const params = JSON.parse(JSON.stringify(defaults));
    if (!hash || hash.length <= 1) {
        return params;
    }
    try {
        const binary = atob(decodeURIComponent(hash.slice(1)));
        const json = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
        const changed = JSON.parse(json);
        if (changed && typeof changed === "object" && !Array.isArray(changed)) {
            for (const [name, value] of Object.entries(changed)) {
                if (name in params) {
                    params[name] = value;
                }
            }
        }
    } catch (e) {
        // ignore a hash we cannot read
    }
    return params;
}

/**
 * Render rows one at a time. `renderOne(row)` resolves to the STL bytes. A failing row is
 * recorded and skipped. Resolves {files: [{row, data}], failures: [{row, error}]}.
 */
export async function renderAll(rows, { renderOne, onProgress = () => {} }) {
    const files = [];
    const failures = [];
    onProgress(0, rows.length);
    for (let i = 0; i < rows.length; i++) {
        try {
            files.push({ row: rows[i], data: await renderOne(rows[i]) });
        } catch (e) {
            failures.push({ row: rows[i], error: String(e?.message ?? e) });
        }
        onProgress(i + 1, rows.length);
    }
    return { files, failures };
}

// ── browser UI ──────────────────────────────────────────────────────

const SIZE_FALLBACK = ["25mm", "28mm", "32mm", "40mm", "60mm vertical", "60x35 oval"];

/** One copy of the editor's worker, used for rendering one plate at a time. */
function createRenderer(model) {
    const worker = new Worker(new URL(model.workerUrl, document.baseURI), { type: "module" });
    let pending = null;
    const settle = (fn, value) => {
        const p = pending;
        pending = null;
        if (p) {
            p[fn](value);
        }
    };
    worker.addEventListener("message", (event) => {
        const m = event.data;
        if (!m || typeof m !== "object") {
            return;
        }
        if (m.type === "ok") {
            settle("resolve", new Uint8Array(m.stl));
        } else if (m.type === "error") {
            settle("reject", new Error(m.error ? String(m.error) : "Render failed"));
        }
    });
    worker.addEventListener("error", (event) => {
        settle("reject", new Error(event.message || "The worker crashed"));
    });
    return {
        renderOne(params) {
            return new Promise((resolve, reject) => {
                pending = { resolve, reject };
                worker.postMessage({
                    type: "render",
                    input: model.scadInputPath,
                    previewStyle: model.previewStyle || "shaded",
                    normalParams: params,
                    additionalParams: {},
                });
            });
        },
        close() {
            worker.terminate();
        },
    };
}

function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key === "class") {
            node.className = value;
        } else if (key in node) {
            node[key] = value;
        } else {
            node.setAttribute(key, value);
        }
    }
    node.append(...children);
    return node;
}

function baseSizeOptions() {
    const options = [];
    for (const option of document.querySelectorAll('select.customizer[attr-name="Base_size"] option')) {
        try {
            options.push(JSON.parse(option.value));
        } catch (e) {
            // skip unreadable option
        }
    }
    return options.length > 0 ? options : SIZE_FALLBACK;
}

function download(bytes, filename, mimeType) {
    const link = el("a", { href: URL.createObjectURL(new Blob([bytes], { type: mimeType })), download: filename });
    document.body.append(link);
    link.click();
    link.remove();
}

function init() {
    const model = window.__WOSE_MODEL__;
    const profilesButton = document.querySelector('[data-bs-target="#profiles-modal"]');
    if (!model || !profilesButton) {
        console.warn("Gang import: the editor page was not found, so the panel is not available.");
        return;
    }

    let gang = null;
    let rows = [];
    let busy = false;

    const urlInput = el("input", { class: "form-control", type: "text", placeholder: "https://www.mundamanager.com/gang/…", ariaLabel: "Gang link" });
    const importButton = el("button", { class: "btn btn-primary", type: "button" }, "Import");
    const status = el("div", { class: "small mb-2", role: "status" });
    const tableBody = el("tbody");
    const tableWrap = el(
        "div",
        { class: "d-none" },
        el(
            "div",
            { class: "d-flex gap-2 mb-2" },
            el("button", { class: "btn btn-sm btn-outline-secondary", type: "button", onclick: () => setAll(true) }, "Select all"),
            el("button", { class: "btn btn-sm btn-outline-secondary", type: "button", onclick: () => setAll(false) }, "Clear all"),
        ),
        el(
            "table",
            { class: "table table-sm align-middle" },
            el("thead", {}, el("tr", {}, el("th", {}), el("th", {}, "Plate text"), el("th", {}, "Base size"), el("th", {}, "Fighter type"))),
            tableBody,
        ),
    );
    const progress = el("span", { class: "me-auto small", role: "status" });
    const renderButton = el("button", { class: "btn btn-success", type: "button", disabled: true }, "Render selected");

    const modal = el(
        "div",
        { class: "modal fade", id: "gang-import-modal", tabIndex: -1, ariaHidden: "true" },
        el(
            "div",
            { class: "modal-dialog modal-xl modal-dialog-scrollable" },
            el(
                "div",
                { class: "modal-content" },
                el(
                    "div",
                    { class: "modal-header" },
                    el("h5", { class: "modal-title" }, "Import a gang from Munda Manager"),
                    el("button", { type: "button", class: "btn-close", "data-bs-dismiss": "modal", "aria-label": "Close" }),
                ),
                el(
                    "div",
                    { class: "modal-body" },
                    el("p", { class: "small text-muted" }, "Paste the link to a gang. Font, arc and other settings come from the sidebar; the plate text and base size can be changed per fighter here. Your changes are remembered in this browser."),
                    el("div", { class: "input-group mb-2" }, urlInput, importButton),
                    status,
                    tableWrap,
                ),
                el("div", { class: "modal-footer" }, progress, renderButton),
            ),
        ),
    );
    document.body.append(modal);
    profilesButton.after(
        " ",
        el("button", { type: "button", class: "btn btn-secondary", "data-bs-toggle": "modal", "data-bs-target": "#gang-import-modal" }, "Gang import"),
    );

    function sidebar() {
        return readSidebarParams(model.defaultCustomization, window.location.hash);
    }

    function setBusy(value) {
        busy = value;
        importButton.disabled = value;
        urlInput.disabled = value;
        for (const control of tableBody.querySelectorAll("input, select")) {
            control.disabled = value;
        }
        updateRenderButton();
    }

    function updateRenderButton() {
        const count = rows.filter((r) => r.include && r.text.trim() !== "").length;
        renderButton.disabled = busy || count === 0;
        renderButton.textContent = count > 0 ? `Render ${count} selected` : "Render selected";
    }

    function setAll(value) {
        for (const row of rows) {
            row.include = value;
        }
        for (const box of tableBody.querySelectorAll('input[type="checkbox"]')) {
            box.checked = value;
        }
        updateRenderButton();
    }

    function remember(row) {
        saveChoice(window.localStorage, row.id, { text: row.text !== row.name ? row.text : "", base: row.base });
    }

    function buildSelect(row) {
        const select = el("select", { class: "form-select form-select-sm", ariaLabel: `Base size for ${row.name}` });
        select.append(el("option", { value: "", className: "same-as-sidebar" }, `Same as sidebar (${sidebar().Base_size})`));
        for (const size of baseSizeOptions()) {
            select.append(el("option", { value: size }, size));
        }
        select.value = row.base;
        select.addEventListener("change", () => {
            row.base = select.value;
            remember(row);
        });
        return select;
    }

    function buildRows() {
        tableBody.replaceChildren(
            ...rows.map((row) => {
                const box = el("input", { type: "checkbox", class: "form-check-input", checked: row.include, ariaLabel: `Include ${row.name}` });
                box.addEventListener("change", () => {
                    row.include = box.checked;
                    updateRenderButton();
                });
                const text = el("input", { type: "text", class: "form-control form-control-sm", value: row.text, ariaLabel: `Plate text for ${row.name}` });
                text.addEventListener("input", () => {
                    row.text = text.value;
                    remember(row);
                    updateRenderButton();
                });
                return el("tr", { id: `gang-row-${row.id}` }, el("td", {}, box), el("td", {}, text), el("td", {}, buildSelect(row)), el("td", { class: "text-muted small" }, row.type));
            }),
        );
    }

    function showStatus(message, kind = "text-muted") {
        status.className = `small mb-2 ${kind}`;
        status.textContent = message;
    }

    modal.addEventListener("show.bs.modal", () => {
        // Keep the "same as sidebar" labels in step with the sidebar.
        for (const option of tableBody.querySelectorAll("option.same-as-sidebar")) {
            option.textContent = `Same as sidebar (${sidebar().Base_size})`;
        }
    });

    async function doImport() {
        const id = parseGangId(urlInput.value);
        if (!id) {
            showStatus("That does not look like a Munda Manager gang link.", "text-danger");
            return;
        }
        setBusy(true);
        showStatus("Importing…");
        try {
            gang = await fetchGang(id);
            rows = applyChoices(gang.fighters, loadChoices(window.localStorage));
            buildRows();
            tableWrap.classList.remove("d-none");
            showStatus(`${gang.name}: ${rows.length} fighters. Fighters who are out of action, and vehicles, are not ticked.`);
        } catch (e) {
            showStatus(e.message, "text-danger");
        } finally {
            setBusy(false);
        }
    }

    async function doRender() {
        const base = sidebar();
        const selected = rows.filter((r) => r.include && r.text.trim() !== "");
        const paramsFor = (row) => ({ ...base, Text: row.text.trim(), Base_size: row.base || base.Base_size });
        for (const tr of tableBody.querySelectorAll("tr")) {
            tr.classList.remove("table-danger");
            tr.removeAttribute("title");
        }
        setBusy(true);
        let renderer = createRenderer(model);
        try {
            const result = await renderAll(selected, {
                renderOne: async (row) => {
                    try {
                        return await renderer.renderOne(paramsFor(row));
                    } catch (e) {
                        // Some worker failures leave it unable to render anything else, so
                        // start the next row with a fresh worker.
                        renderer.close();
                        renderer = createRenderer(model);
                        throw e;
                    }
                },
                onProgress: (done, total) => {
                    progress.textContent = `Rendered ${done} of ${total}`;
                },
            });
            for (const failure of result.failures) {
                const tr = document.getElementById(`gang-row-${failure.row.id}`);
                tr?.classList.add("table-danger");
                tr?.setAttribute("title", failure.error);
            }
            if (result.files.length > 0) {
                const names = uniqueNames(
                    result.files.map((f) => safeFileName(exportStem(model.exportFileStem, paramsFor(f.row), `nameplate-${f.row.text}`))),
                );
                const zip = buildZip(result.files.map((f, i) => ({ name: `${names[i]}.stl`, data: f.data })));
                download(zip, `${safeFileName(gang.name)}.zip`, "application/zip");
            }
            const failed = result.failures.length;
            progress.textContent =
                failed === 0
                    ? `Downloaded ${result.files.length} nameplates`
                    : `Downloaded ${result.files.length} nameplates. ${failed} failed (highlighted in the table; hover for the reason).`;
        } catch (e) {
            progress.textContent = `Something went wrong: ${e.message}`;
        } finally {
            renderer.close();
            setBusy(false);
        }
    }

    importButton.addEventListener("click", doImport);
    urlInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            doImport();
        }
    });
    renderButton.addEventListener("click", doRender);
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
    init();
}
