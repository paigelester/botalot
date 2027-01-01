// Checks draft tickets against the OpenSpec change they came from. Works on text alone: no agent, no GitHub.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const CHANGES_DIR = "openspec/changes";

const STEP = /^[-*]\s+\*\*(GIVEN|WHEN|THEN|AND|BUT)\*\*:?\s*(.*)$/i;
const squash = (text) => text.replace(/\s+/g, " ").trim();
const lines = (text) => text.split(/\r?\n/);

/** The body of a `## heading` section, or null when the text has no such section. */
function section(text, heading) {
  const all = lines(text);
  const start = all.findIndex((l) => /^##\s/.test(l) && squash(l.slice(2)).toLowerCase() === heading.toLowerCase());
  if (start === -1) return null;
  const length = all.slice(start + 1).findIndex((l) => /^##?\s/.test(l));
  return all.slice(start + 1, length === -1 ? undefined : start + 1 + length).join("\n").trim();
}

/**
 * The criteria a change's spec asks for, each as the one line a ticket must carry: every scenario that is added
 * or modified, and every requirement that is removed. A renamed requirement changes no behaviour, so it asks for none.
 */
export function specCriteria(spec) {
  const criteria = [];
  const problems = [];
  let removing = false;
  let scenario = null;
  const finish = () => {
    if (!scenario) return;
    if (scenario.steps.length === 0) problems.push(`Scenario "${scenario.title}" has no WHEN or THEN steps.`);
    else criteria.push(`**${scenario.title}**: ${scenario.steps.join(" ")}`);
    scenario = null;
  };
  for (const line of lines(spec)) {
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      finish();
      const title = squash(heading[2]);
      if (heading[1].length === 2) removing = /^REMOVED Requirements$/i.test(title);
      const requirement = title.match(/^Requirement:\s*(.+)$/i);
      if (removing && requirement) criteria.push(`**Removed**: ${requirement[1]}`);
      const named = title.match(/^Scenario:\s*(.+)$/i);
      if (!removing && named) scenario = { title: named[1], steps: [] };
      continue;
    }
    if (!scenario || !line.trim()) continue;
    const step = line.trim().match(STEP);
    if (step) scenario.steps.push(squash(`${step[1].toUpperCase()} ${step[2]}`));
    else if (scenario.steps.length) scenario.steps.push(squash(line));
  }
  finish();
  return { criteria, problems };
}

/** What one draft ticket says: its title, the criteria it carries, and whether it is a parent of other tickets. */
export function readDraft(text) {
  const criteria = [];
  for (const line of lines(section(text, "Acceptance criteria") ?? "")) {
    const box = line.match(/^\s*[-*]\s+\[[ xX]\]\s+(.*)$/);
    if (box) criteria.push(squash(box[1]));
    else if (line.trim() && criteria.length) criteria.push(squash(`${criteria.pop()} ${line}`));
    else if (line.trim()) criteria.push(squash(line));
  }
  return { title: text.match(/^#\s+(.+)$/m)?.[1].trim() ?? null, criteria, parent: section(text, "Children") !== null };
}

/** The questions a proposal still leaves open, or null when there are none. */
export function openQuestions(proposal) {
  const body = section(proposal, "Open Questions");
  return body && !/^[-*\s]*none\.?$/i.test(body) ? body : null;
}

/**
 * Every way the drafts and the spec disagree. `drafts` is a list of { file, text }. An empty list means every
 * criterion the spec asks for is in exactly one ticket, word for word, and no ticket asks for anything else.
 */
export function matchProblems({ change, proposal, specs, drafts }) {
  const problems = [];
  const wanted = new Map();
  for (const spec of specs) {
    const read = specCriteria(spec);
    problems.push(...read.problems);
    for (const c of read.criteria) wanted.set(c, []);
  }
  if (wanted.size === 0) problems.push(`The change "${change}" has no scenarios and removes nothing, so there is nothing to make tickets from.`);
  if (openQuestions(proposal)) problems.push("The proposal still has open questions. Settle them, then take them out, before making tickets.");

  for (const { file, text } of drafts) {
    const draft = readDraft(text);
    if (!draft.title) problems.push(`${file} has no title: start it with a "# " line.`);
    if (!text.includes(`${CHANGES_DIR}/${change}`)) problems.push(`${file} doesn't link to its spec: name ${CHANGES_DIR}/${change}.`);
    if (draft.parent && draft.criteria.length) problems.push(`${file} is a parent, so its criteria belong in its children.`);
    if (!draft.parent && draft.criteria.length === 0) problems.push(`${file} has no acceptance criteria.`);
    for (const c of draft.criteria) {
      if (wanted.has(c)) wanted.get(c).push(file);
      else problems.push(`${file} asks for something the spec doesn't say, or not in its words: ${c}`);
    }
  }
  for (const [criterion, files] of wanted) {
    if (files.length === 0) problems.push(`No ticket has: - [ ] ${criterion}`);
    if (files.length > 1) problems.push(`More than one ticket has (${files.join(", ")}): ${criterion}`);
  }
  return { problems, criteria: wanted.size };
}

/** Read a change and a folder of draft tickets from disk, and check one against the other. */
export function checkTickets(repo, change, draftsDir) {
  const dir = join(repo, CHANGES_DIR, change);
  const proposalPath = join(dir, "proposal.md");
  if (!existsSync(proposalPath)) throw new Error(`${CHANGES_DIR}/${change}/proposal.md is missing. Name a change that has a proposal and specs.`);
  if (!existsSync(draftsDir)) throw new Error(`${draftsDir} does not exist. Give the folder that holds the draft tickets.`);
  const specsDir = join(dir, "specs");
  const specFiles = existsSync(specsDir) ? readdirSync(specsDir, { recursive: true }).filter((f) => f.endsWith("spec.md")).sort() : [];
  const draftFiles = readdirSync(draftsDir).filter((f) => f.endsWith(".md")).sort();
  if (draftFiles.length === 0) throw new Error(`${draftsDir} has no .md files, so there are no draft tickets to check.`);
  const result = matchProblems({
    change,
    proposal: readFileSync(proposalPath, "utf8"),
    specs: specFiles.map((f) => readFileSync(join(specsDir, f), "utf8")),
    drafts: draftFiles.map((file) => ({ file, text: readFileSync(join(draftsDir, file), "utf8") })),
  });
  return { ...result, tickets: draftFiles.length };
}
