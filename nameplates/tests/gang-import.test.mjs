import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
    parseGangId,
    parseGang,
    safeFileName,
    uniqueNames,
    loadChoices,
    saveChoice,
    applyChoices,
    buildZip,
    whenEditorReady,
    renderPlate,
    plateFileName,
    parameterOptions,
    plateParams,
    renderAll,
} from "../gang-import.js";

const ID = "cb7a8c6a-ff25-4b40-8b7f-a7aacd795d56";

// ── gang id and data ────────────────────────────────────────────────

test("parseGangId accepts a gang URL, a bare id and padded input", () => {
    assert.equal(parseGangId(`https://www.mundamanager.com/gang/${ID}`), ID);
    assert.equal(parseGangId(ID), ID);
    assert.equal(parseGangId(`  ${ID.toUpperCase()} \n`), ID);
});

test("parseGangId rejects empty and non-UUID input", () => {
    assert.equal(parseGangId(""), null);
    assert.equal(parseGangId("https://www.mundamanager.com/gang/abc"), null);
    assert.equal(parseGangId(undefined), null);
});

const apiGang = {
    gang: { name: "Jericites" },
    fighters: [
        { id: "f1", name: "Kal Jericho", type: "Leader", killed: false, retired: false, enslaved: false, captured: false, is_vehicle: false },
        { id: "f2", name: "", type: "Outcast Hive Scum", killed: false, retired: false, enslaved: false, captured: false, is_vehicle: false },
        { id: "f3", name: "Dead Dave", type: "Ganger", killed: true, retired: false, enslaved: false, captured: false, is_vehicle: false },
        { id: "f4", name: "Old Ned", type: "Ganger", killed: false, retired: true, enslaved: false, captured: false, is_vehicle: false },
        { id: "f5", name: "Slave", type: "Ganger", killed: false, retired: false, enslaved: true, captured: false, is_vehicle: false },
        { id: "f6", name: "Prisoner", type: "Ganger", killed: false, retired: false, enslaved: false, captured: true, is_vehicle: false },
        { id: "f7", name: "Bike", type: "Vehicle", killed: false, retired: false, enslaved: false, captured: false, is_vehicle: true },
    ],
};

test("parseGang maps fighters and decides who is included", () => {
    const gang = parseGang(apiGang);
    assert.equal(gang.name, "Jericites");
    assert.deepEqual(
        gang.fighters.map((f) => [f.id, f.name, f.include]),
        [
            ["f1", "Kal Jericho", true],
            ["f2", "Outcast Hive Scum", true],
            ["f3", "Dead Dave", false],
            ["f4", "Old Ned", false],
            ["f5", "Slave", false],
            ["f6", "Prisoner", false],
            ["f7", "Bike", false],
        ],
    );
    assert.equal(gang.fighters[0].type, "Leader");
});

test("parseGang rejects data without fighters", () => {
    assert.throws(() => parseGang({}), /fighters/);
});

// ── file names ──────────────────────────────────────────────────────

test("safeFileName removes characters that are unsafe in file names", () => {
    assert.equal(safeFileName("Violet/Violent"), "Violet_Violent");
    assert.equal(safeFileName('a:b*c?"d<e>f|g\\h'), "a_b_c__d_e_f_g_h");
    assert.equal(safeFileName("  lots   of   space "), "lots of space");
    assert.equal(safeFileName(""), "nameplate");
    assert.equal(safeFileName("x".repeat(300)).length, 100);
});

test("uniqueNames numbers duplicates without case sensitivity", () => {
    assert.deepEqual(uniqueNames(["a", "a", "b", "A"]), ["a", "a (2)", "b", "A (3)"]);
});

// ── remembered choices ──────────────────────────────────────────────

function memoryStorage(initial = {}) {
    const data = { ...initial };
    return {
        getItem: (k) => (k in data ? data[k] : null),
        setItem: (k, v) => {
            data[k] = String(v);
        },
    };
}

test("saveChoice stores per fighter and removes empty choices", () => {
    const storage = memoryStorage();
    saveChoice(storage, "f1", { base: "32mm" });
    saveChoice(storage, "f2", { text: "Scabby" });
    assert.deepEqual(loadChoices(storage), { f1: { base: "32mm" }, f2: { text: "Scabby" } });
    saveChoice(storage, "f1", {});
    assert.deepEqual(loadChoices(storage), { f2: { text: "Scabby" } });
});

test("loadChoices tolerates corrupt data", () => {
    assert.deepEqual(loadChoices(memoryStorage({ "gang-import.choices.v1": "{nope" })), {});
});

test("applyChoices sets edited values and leaves others following the sidebar", () => {
    const fighters = parseGang(apiGang).fighters.slice(0, 2);
    const rows = applyChoices(fighters, { f1: { base: "40mm", text: "KAL" } }, ["25mm", "40mm"]);
    assert.equal(rows[0].base, "40mm");
    assert.equal(rows[0].text, "KAL");
    assert.equal(rows[1].base, "");
    assert.equal(rows[1].text, "Outcast Hive Scum");
});

test("applyChoices ignores a remembered base size that is no longer a choice", () => {
    const fighters = parseGang(apiGang).fighters.slice(0, 2);
    const rows = applyChoices(fighters, { f1: { base: "50mm" }, f2: { base: "32mm" } }, ["25mm", "32mm"]);
    assert.deepEqual(rows.map((r) => r.base), ["", "32mm"]);
});

// ── zip ─────────────────────────────────────────────────────────────

test("buildZip produces a zip that Python can read back", () => {
    const enc = new TextEncoder();
    const bytes = buildZip([
        { name: "nameplate-Flare.stl", data: enc.encode("solid flare") },
        { name: "nameplate-Zoë.stl", data: new Uint8Array([0, 1, 2, 255]) },
    ]);
    const dir = mkdtempSync(join(tmpdir(), "zip-"));
    const file = join(dir, "t.zip");
    writeFileSync(file, bytes);
    const out = execFileSync("python3", [
        "-I",
        "-c",
        "import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);" +
            "print(json.dumps({'bad':z.testzip(),'files':{n:list(z.read(n)) for n in z.namelist()}}))",
        file,
    ]).toString();
    const result = JSON.parse(out);
    assert.equal(result.bad, null);
    assert.deepEqual(Object.keys(result.files), ["nameplate-Flare.stl", "nameplate-Zoë.stl"]);
    assert.deepEqual(result.files["nameplate-Zoë.stl"], [0, 1, 2, 255]);
    assert.deepEqual(result.files["nameplate-Flare.stl"], [...enc.encode("solid flare")]);
});

// ── scripting API ───────────────────────────────────────────────────

test("whenEditorReady returns an API that is already there", async () => {
    const api = {};
    const win = new EventTarget();
    win.webOpenscadEditor = api;
    assert.equal(await whenEditorReady(win), api);
});

test("whenEditorReady waits for the ready event", async () => {
    const api = {};
    const win = new EventTarget();
    const waiting = whenEditorReady(win);
    const event = new Event("web-openscad-editor:ready");
    event.detail = api;
    win.dispatchEvent(event);
    assert.equal(await waiting, api);
});

test("renderPlate asks the editor to render and returns the STL bytes", async () => {
    const asked = [];
    const editor = {
        render: async (params) => {
            asked.push(params);
            return { stl: new Blob([new Uint8Array([1, 2, 3])]) };
        },
    };
    assert.deepEqual(await renderPlate(editor, { Text: "Flare" }), new Uint8Array([1, 2, 3]));
    assert.deepEqual(asked, [{ Text: "Flare" }]);
});

test("plateFileName uses the editor's rule, made safe", () => {
    const editor = { exportFileStem: (params) => `nameplate-${params.Text}` };
    assert.equal(plateFileName(editor, { Text: "Violet/Violent" }), "nameplate-Violet_Violent");
});

test("plateFileName falls back to the plate text when there is no rule", () => {
    assert.equal(plateFileName({ exportFileStem: () => "" }, { Text: "Flare" }), "nameplate-Flare");
});

test("parameterOptions lists a parameter's choices from the schema", () => {
    const editor = {
        getParameterSchema: () => ({
            properties: { Base_size: { oneOf: [{ const: "25mm", title: "25mm" }, { const: "32mm", title: "32mm" }] } },
        }),
    };
    assert.deepEqual(parameterOptions(editor, "Base_size"), ["25mm", "32mm"]);
});

test("parameterOptions is empty for a missing parameter or one without choices", () => {
    const editor = { getParameterSchema: () => ({ properties: { Base_size: { type: "string" } } }) };
    assert.deepEqual(parameterOptions(editor, "Base_size"), []);
    assert.deepEqual(parameterOptions(editor, "Nothing"), []);
});

test("plateParams uses the row's base size, else the sidebar's", () => {
    const sidebar = { Text: "x", Base_size: "25mm", Font: "Anton" };
    assert.deepEqual(plateParams(sidebar, { text: " Flare ", base: "32mm" }), { Text: "Flare", Base_size: "32mm", Font: "Anton" });
    assert.deepEqual(plateParams(sidebar, { text: "Flare", base: "" }), { Text: "Flare", Base_size: "25mm", Font: "Anton" });
});

test("plateParams adds no base size when the model has no such parameter", () => {
    assert.deepEqual(plateParams({ Text: "x" }, { text: "Flare", base: "" }), { Text: "Flare" });
});

// ── render loop ─────────────────────────────────────────────────────

test("renderAll renders in order, reports progress and survives failures", async () => {
    const rows = [
        { id: "a", text: "One", base: "25mm" },
        { id: "b", text: "Two", base: "32mm" },
        { id: "c", text: "Three", base: "25mm" },
    ];
    const seen = [];
    const progress = [];
    const result = await renderAll(rows, {
        renderOne: async (row) => {
            seen.push(row.text);
            if (row.text === "Two") {
                throw new Error("boom");
            }
            return new Uint8Array([row.text.length]);
        },
        onProgress: (done, total) => progress.push([done, total]),
    });
    assert.deepEqual(seen, ["One", "Two", "Three"]);
    assert.deepEqual(progress, [[0, 3], [1, 3], [2, 3], [3, 3]]);
    assert.deepEqual(result.files.map((f) => f.row.id), ["a", "c"]);
    assert.equal(result.failures.length, 1);
    assert.equal(result.failures[0].row.id, "b");
    assert.match(result.failures[0].error, /boom/);
});
