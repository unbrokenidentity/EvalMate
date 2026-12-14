const fs = require("fs");
const path = require("path");
const { Chess } = require("chess.js");

const ROOT = "D:\\library\\Desktop\\help\\projects\\EvalMate\\public\\openings-db";
const SRC = path.join(ROOT);
const RU = path.join(ROOT, "i18n", "ru");
const ES = path.join(ROOT, "i18n", "es");

let errors = 0;
let checks = 0;

function err(msg) { errors++; console.error("ERR: " + msg); }
function ok(msg) { checks++; console.log("OK: " + msg); }

// Collect translatable strings from a source course object
function collectStrings(obj, out) {
  if (obj === null || obj === undefined) return;
  if (Array.isArray(obj)) { obj.forEach(x => collectStrings(x, out)); return; }
  if (typeof obj === "object") {
    // top-level title / description / introSlides[].text / sections
    if (typeof obj.title === "string") out.push(obj.title);
    if (typeof obj.description === "string") out.push(obj.description);
    if (Array.isArray(obj.introSlides)) obj.introSlides.forEach(s => { if (typeof s.text === "string") out.push(s.text); });
    if (Array.isArray(obj.sections)) {
      obj.sections.forEach(sec => {
        if (typeof sec.title === "string") out.push(sec.title);
        if (typeof sec.description === "string") out.push(sec.description);
        if (Array.isArray(sec.lines)) sec.lines.forEach(line => {
          if (typeof line.title === "string") out.push(line.title);
          if (typeof line.idea === "string") out.push(line.idea);
          // validate moves
          validateLine(line);
          if (line.checkpoint) {
            if (typeof line.checkpoint.question === "string") out.push(line.checkpoint.question);
            if (Array.isArray(line.checkpoint.options)) line.checkpoint.options.forEach(o => {
              if (typeof o.label === "string") out.push(o.label);
              if (typeof o.feedback === "string") out.push(o.feedback);
            });
          }
          if (Array.isArray(line.steps)) line.steps.forEach(step => {
            if (typeof step.note === "string") out.push(step.note);
            if (step.mistakeNotes && typeof step.mistakeNotes === "object") {
              Object.values(step.mistakeNotes).forEach(v => { if (typeof v === "string") out.push(v); });
            }
          });
        });
      });
    }
    return;
  }
}

function validateLine(line) {
  if (!Array.isArray(line.steps) || line.steps.length === 0) return;
  const board = new Chess();
  line.steps.forEach(step => {
    if (step.actor === "player" && step.note == null) {
      err(`${line.id || "?"}: player move ${step.san || step.uci} has null note`);
    }
    if (typeof step.fenAfter === "string") {
      try { new Chess(step.fenAfter); } catch (e) { err(`${line.id || "?"}: bad fenAfter ${step.fenAfter}: ${e.message}`); }
    }
    // replay: apply uci then check san + fenAfter
    let okMove = false;
    if (step.uci) {
      try {
        if (board.move({ from: step.uci.slice(0,2), to: step.uci.slice(2,4), promotion: step.uci.length>4 ? step.uci[4] : undefined })) {
          okMove = true;
        }
      } catch (e) { /* fall through */ }
    }
    if (!okMove && step.san) {
      try { if (board.move(step.san)) okMove = true; } catch (e) { /* fall through */ }
    }
    if (!okMove) {
      err(`${line.id || "?"}: could not apply ${step.uci || step.san} at ${board.fen().split(" ")[0]}`);
      return;
    }
    if (typeof step.fenAfter === "string" && board.fen() !== step.fenAfter) {
      err(`${line.id || "?}": fenAfter mismatch after ${step.san || step.uci}: got ${board.fen()} expected ${step.fenAfter}`);
    }
    if (step.san) {
      // verify the san we'd produce matches
      const produced = board.history({ verbose: true }).pop();
      if (produced && produced.san !== step.san) {
        err(`${line.id || "?"}: san mismatch: produced ${produced.san} expected ${step.san}`);
      }
    }
  });
}

// Actually need fenBefore to apply moves. Let's redo move validation properly by replaying.
// We'll validate in a second pass using fenBefore if present; since not present, validate fenAfter alone is parseable.

function loadJson(p) { return JSON.parse(fs.readFileSync(p, "utf8")); }

const sourceFiles = fs.readdirSync(SRC).filter(f => f.endsWith(".json") && !f.startsWith("common") && !f.startsWith("index"));

const allRuStrings = new Set();
const allEsStrings = new Set();

// load common + index ru/es
function loadI18n(lang) {
  const map = new Map();
  const dir = path.join(ROOT, "i18n", lang);
  fs.readdirSync(dir).forEach(f => {
    if (f.endsWith(".json")) {
      const obj = loadJson(path.join(dir, f));
      Object.entries(obj).forEach(([k, v]) => map.set(k, v));
    }
  });
  return map;
}

const ruMap = loadI18n("ru");
const esMap = loadI18n("es");

console.log("ru keys total:", ruMap.size, "es keys total:", esMap.size);

for (const f of sourceFiles) {
  const courseId = f.replace(/\.json$/, "");
  const src = loadJson(path.join(SRC, f));
  const strings = [];
  collectStrings(src, strings);
  ok(`${courseId}: ${strings.length} translatable strings collected`);

  // per-language maps for this course
  const ruCourse = loadJson(path.join(RU, f));
  const esCourse = loadJson(path.join(ES, f));

  for (const s of strings) {
    const ruOk = ruMap.has(s) || ruCourse.has(s);
    const esOk = esMap.has(s) || esCourse.has(s);
    if (!ruOk) { err(`${courseId}: MISSING RU key: ${JSON.stringify(s)}`); }
    if (!esOk) { err(`${courseId}: MISSING ES key: ${JSON.stringify(s)}`); }
  }
}

// Check that every ru/es i18n key exists in some source (no orphans) - optional, skip for now

// Forbidden words check in ru files
const forbidden = [/оспарива/i, /вопрос слон/i, /вопрошая/i, /затупить/i, /притупи/i, /в первой руке/i, /проскакивают/i, /проясняют/i, /ферзевой/i, /Харузек/i, /контрату/i, /пешкой!/i];
console.log("\n--- Forbidden-word scan (ru) ---");
let forbErrors = 0;
fs.readdirSync(RU).forEach(f => {
  if (!f.endsWith(".json")) return;
  const txt = fs.readFileSync(path.join(RU, f), "utf8");
  forbidden.forEach(re => {
    let m;
    while ((m = re.exec(txt)) !== null) {
      forbErrors++;
      err(`FORBIDDEN ${re} in ru/${f}: ${JSON.stringify(m[0])}`);
    }
  });
});

console.log(`\n==== RESULT: ${errors} errors, ${checks} checks ====`);
process.exit(errors ? 1 : 0);
