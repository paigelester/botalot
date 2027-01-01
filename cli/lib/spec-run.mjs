// The spec workflow. Botalot holds the order: each command is one step, refuses unless the steps before it passed on
// the files as they are now, and ends by saying what comes next. Claude only writes the words and judges them.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { runAgent } from "./agent.mjs";
import { openspecFolder } from "./contract.mjs";
import { BRAIN, botalotHome } from "./paths.mjs";
import { DESIGN_DRAFT, SPEC_DRAFT, checkSpec, checkTickets, createChange, readChange, splitTicket, writeTickets } from "./specs.mjs";
import { createTicket, labelNames, typeNames } from "./tickets.mjs";

export const MAX_ROUNDS = 3;

const FINDINGS = {
  type: "object",
  required: ["findings"],
  additionalProperties: false,
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        required: ["file", "kind", "words", "problem", "fix"],
        additionalProperties: false,
        properties: {
          file: { type: "string" },
          kind: { enum: ["vague", "fluff", "repeated", "clash", "gap"] },
          words: { type: "string", description: "The words it is about, copied from the file." },
          problem: { type: "string" },
          fix: { type: "string", description: "The words to use instead, or the question to ask the human." },
        },
      },
    },
  },
};

const hash = (text) => createHash("sha256").update(text).digest("hex");
/** What a check or approval was given on. Any change to either file makes it someone else's. */
const stamp = ({ proposal, spec }) => hash(JSON.stringify([proposal, spec].map((t) => t.replace(/\r\n/g, "\n"))));

function home(repo, change) {
  return join(botalotHome(), "specs", `${basename(repo)}-${hash(repo).slice(0, 8)}-${change}`);
}

function load(repo, change) {
  const path = join(home(repo, change), "state.json");
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { rounds: 0, problems: [], passed: null, approved: null, design: false, filed: {} };
}

function save(repo, change, state) {
  mkdirSync(home(repo, change), { recursive: true });
  writeFileSync(join(home(repo, change), "state.json"), JSON.stringify(state, null, 2));
}

const bullets = (list) => list.map((p) => `- ${p}`).join("\n");
const ticketsDir = (repo, change) => join(home(repo, change), "tickets");

function refuseIfFiled(state, change) {
  if (state.filed[SPEC_DRAFT]) throw new Error(`The spec ticket for "${change}" is already on GitHub: ${state.filed[SPEC_DRAFT].url}`);
}

/** Step 4: the proposal and spec files, with their fixed sections and nothing filled in. */
export function create(repo, change, area, title) {
  const made = createChange(repo, change, area, title);
  rmSync(home(repo, change), { recursive: true, force: true });
  save(repo, change, load(repo, change));
  return [`Created ${made.proposalPath} and ${made.specPath}.`, ...made.notes, `Next: fill them in, ask the human if they are ready to check, then run: spec check ${change}`].join("\n");
}

/**
 * Steps 7 and 8: the format, then a fresh Claude on the content. Each failed check is a round, and after three the
 * human decides. Returns { ok, text }.
 */
export async function check(repo, change, { timeoutMs = 9 * 60_000, onActivity } = {}) {
  const state = load(repo, change);
  refuseIfFiled(state, change);
  if (state.rounds >= MAX_ROUNDS && !state.passed) throw new Error(stuckText(state, change));

  // The files as they are at the start: an edit made while the fresh Claude reads doesn't count as checked.
  let files = null;
  let problems = [];
  try {
    files = readChange(repo, change);
  } catch (err) {
    if (!err.problems) throw err;
    problems = err.problems;
  }
  if (files) {
    const format = await checkSpec(repo, change);
    if (!format.ok) problems = [`OpenSpec's format check failed:\n${format.output}`];
  }
  const formatOk = problems.length === 0;
  if (formatOk) problems = await freshLook(repo, change, { timeoutMs, onActivity });

  state.approved = null;
  state.problems = problems;
  state.passed = problems.length ? null : stamp(files);
  state.looked = formatOk ? stamp(files) : null;
  state.rounds = problems.length ? state.rounds + 1 : 0;
  save(repo, change, state);

  if (!problems.length) return { ok: true, text: `The format and content checks pass.\nNext: show the human the proposal and spec, ask if the screens need designing, then run: spec approve ${change} (add --design if they do)` };
  if (state.rounds >= MAX_ROUNDS) return { ok: false, text: stuckText(state, change) };
  return { ok: false, text: `The ${formatOk ? "content" : "format"} check failed, round ${state.rounds} of ${MAX_ROUNDS}:\n${bullets(problems)}\nNext: fix these, asking the human about anything that is theirs to decide, then run: spec check ${change}` };
}

function stuckText(state, change) {
  const leave = state.looked ? `\n- leave what is listed and approve it as it is: spec approve ${change}` : "";
  return `The checks have failed ${MAX_ROUNDS} times, so stop here. What is left:\n${bullets(state.problems)}\nNext: show the human this list and ask which they want:\n- three more rounds: spec retry ${change}${leave}`;
}

/** The human's word to go on after three failed rounds. */
export function retry(repo, change) {
  const state = load(repo, change);
  if (state.rounds < MAX_ROUNDS) throw new Error(`The checks for "${change}" haven't stopped, so there is nothing to restart. Run: spec check ${change}`);
  state.rounds = 0;
  save(repo, change, state);
  return `Three more rounds.\nNext: fix what was listed, then run: spec check ${change}`;
}

/** A separate Claude that can only read, and is told nothing about the conversation. Returns what it found. */
async function freshLook(repo, change, { timeoutMs, onActivity }) {
  const folder = `${openspecFolder(repo)}/changes/${change}`;
  const prompt = `${readFileSync(join(BRAIN, "skills", "write-spec", "fresh-look.md"), "utf8")}\n\n---\n\nThe change folder to check is \`${folder}/\`. The specs of what is built are in \`${openspecFolder(repo)}/specs/\`.\n`;
  mkdirSync(home(repo, change), { recursive: true });
  const result = await runAgent({
    cwd: repo,
    prompt,
    schema: FINDINGS,
    permissions: { edits: false, tools: ["Read", "Grep", "Glob"], bash: [] },
    settingsPath: join(home(repo, change), "fresh-look.settings.json"),
    name: `${change} fresh-look`,
    runId: `spec-${change}`,
    timeoutMs,
    onActivity,
  });
  // Not a finding, so it doesn't use up a round.
  if (!result.ok) throw new Error(`The content check could not run: ${result.error}\nNothing was counted. Run it again: spec check ${change}`);
  return result.output.findings.map((f) => `${f.file}, ${f.kind}: "${f.words}". ${f.problem} ${f.fix}`);
}

/** Steps 9 and 10: the human's approval of exactly these files, then the tickets written from them and checked. */
export function approve(repo, change, { design = false } = {}) {
  const state = load(repo, change);
  refuseIfFiled(state, change);
  const files = readChange(repo, change);
  const now = stamp(files);
  const leftAsIs = state.rounds >= MAX_ROUNDS && state.looked === now;
  if (state.passed !== now && !leftAsIs) throw new Error(`The proposal and spec for "${change}" haven't passed the checks as they are now. Run: spec check ${change}`);

  const dir = ticketsDir(repo, change);
  rmSync(dir, { recursive: true, force: true });
  const drafts = writeTickets(repo, change, dir, { design });
  const { problems } = checkTickets(repo, change, dir);
  if (problems.length) throw new Error(`The tickets Botalot wrote don't match their format, which is a fault in Botalot:\n${bullets(problems)}`);
  Object.assign(state, { approved: now, design });
  save(repo, change, state);
  const titles = drafts.map((file) => `- ${splitTicket(readFileSync(join(dir, file), "utf8")).title}  (${join(dir, file)})`);
  return `Approved. The tickets are written and match their format:\n${titles.join("\n")}\nNext: show them to the human, then run: spec file ${change}`;
}

/** Step 12: the tickets go on GitHub straight from their files, and only if they still match what was approved. */
export function file(repo, change) {
  const state = load(repo, change);
  const files = readChange(repo, change);
  if (!state.approved || state.approved !== stamp(files)) throw new Error(`The proposal and spec for "${change}" aren't approved as they are now. Run: spec check ${change}`);
  const dir = ticketsDir(repo, change);
  const { problems } = checkTickets(repo, change, dir);
  if (problems.length) throw new Error(`Nothing was filed, because the tickets don't match their format:\n${bullets(problems)}\nWrite them again: spec approve ${change}`);

  const wanted = [{ draft: SPEC_DRAFT, type: "Spec", label: "factory:refined" }];
  // No workflow can do design work yet, so its ticket isn't offered for building.
  if (state.design) wanted.push({ draft: DESIGN_DRAFT, type: "Design", label: "factory:new" });
  const types = typeNames(repo);
  const missing = wanted.filter((w) => !types.includes(w.type)).map((w) => w.type);
  if (missing.length) throw new Error(`Nothing was filed, because GitHub has no ${missing.join(" or ")} issue type for this repo. Ask the human to run: botalot types --fix`);
  const labels = labelNames(repo);

  const lines = [];
  for (const { draft, type, label } of wanted) {
    if (!state.filed[draft]) {
      let { title, body } = splitTicket(readFileSync(join(dir, draft), "utf8"));
      if (draft === DESIGN_DRAFT) body = body.replace("#<spec ticket>", `#${state.filed[SPEC_DRAFT].number}`);
      const ticket = createTicket(repo, { title, body, type, labels: labels.includes(label) ? [label] : [] });
      state.filed[draft] = ticket;
      // Saved after each one, so a failure on the second never files the first twice.
      save(repo, change, state);
      if (ticket.type !== type) lines.push(`GitHub did not set the ${type} type on #${ticket.number}: that needs write access to the repo.`);
      if (!labels.includes(label)) lines.push(`#${ticket.number} has no ${label} label, because this repo doesn't have it.`);
    }
    lines.unshift(`${type} ticket: ${state.filed[draft].url}`);
  }
  const folder = `${openspecFolder(repo)}/changes/${change}/`;
  return `${lines.join("\n")}\nNext: give the human the links. The spec ticket holds the files now, so ask if you may delete ${folder}, which would get in the way of the ticket's own pull request.`;
}

/** Where a change is, for picking a session up again. */
export function status(repo, change) {
  const state = load(repo, change);
  if (state.filed[SPEC_DRAFT] && (!state.design || state.filed[DESIGN_DRAFT])) return `Done. Filed: ${Object.values(state.filed).map((t) => t.url).join(", ")}`;
  let now;
  try {
    now = stamp(readChange(repo, change));
  } catch (err) {
    return `${err.message}\nNext: fix this, then run: spec check ${change}`;
  }
  if (state.approved === now) return `Approved, and the tickets are written.\nNext: show them to the human, then run: spec file ${change}`;
  if (state.passed === now) return `The checks pass.\nNext: show the human the proposal and spec, then run: spec approve ${change}`;
  if (state.rounds >= MAX_ROUNDS) return stuckText(state, change);
  return `Not checked as it is now (${state.rounds} of ${MAX_ROUNDS} rounds used).\nNext: ask the human if it is ready to check, then run: spec check ${change}`;
}
