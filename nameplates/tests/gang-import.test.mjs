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
    exportStem,
    loadChoices,
    saveChoice,
    applyChoices,
    buildZip,
    readSidebarParams,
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

test("exportStem evaluates the js expression with parameters in scope", () => {
    const rule = { js: "'nameplate-' + Text", fixed: null };
    assert.equal(exportStem(rule, { Text: "Flare" }, "x"), "nameplate-Flare");
});

test("exportStem falls back to the fixed value, then to the fallback", () => {
    assert.equal(exportStem({ fixed: "plate" }, {}, "x"), "plate");
    assert.equal(exportStem({ js: "nope(", fixed: null }, {}, "fallback"), "fallback");
    assert.equal(exportStem(null, {}, "fallback"), "fallback");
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
    const rows = applyChoices(fighters, { f1: { base: "40mm", text: "KAL" } });
    assert.equal(rows[0].base, "40mm");
    assert.equal(rows[0].text, "KAL");
    assert.equal(rows[1].base, "");
    assert.equal(rows[1].text, "Outcast Hive Scum");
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

// ── sidebar settings ────────────────────────────────────────────────

function hashFor(changed) {
    return "#" + encodeURIComponent(Buffer.from(JSON.stringify(changed), "utf8").toString("base64"));
}

test("readSidebarParams overlays the hash on the defaults", () => {
    const defaults = { Text: "Your name", Base_size: "25mm", Font: "Underdog" };
    assert.deepEqual(readSidebarParams(defaults, hashFor({ Font: "Anton", Base_size: "32mm" })), {
        Text: "Your name",
        Base_size: "32mm",
        Font: "Anton",
    });
});

test("readSidebarParams ignores bad hashes and unknown names", () => {
    const defaults = { Text: "x" };
    assert.deepEqual(readSidebarParams(defaults, ""), defaults);
    assert.deepEqual(readSidebarParams(defaults, "#@@@"), defaults);
    assert.deepEqual(readSidebarParams(defaults, hashFor({ Other: 1 })), defaults);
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
