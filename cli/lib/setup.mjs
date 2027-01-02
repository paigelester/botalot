// Setting a repo up: a contract that turns on the spec workflow, and the issue types its tickets use. Nothing is
// guessed, and every other workflow is turned on by hand once the repo says what that workflow needs.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CONTRACT_FILE, DEFAULT_OPENSPEC, checkContract, readContract } from "./contract.mjs";
import { BRAIN_VERSION } from "./paths.mjs";
import { syncTypes } from "./tickets.mjs";

/** The contract every repo starts with. */
const FIRST_CONTRACT = `{
  "botalot": "${BRAIN_VERSION}",
  "workflows": ["spec"],
  "openspecLocation": "${DEFAULT_OPENSPEC}"
}
`;

/** One line saying what happened to the knowledge index. */
export function indexLine({ status, file, why }) {
  if (status === "skipped") return `No knowledge index was written: ${why}.`;
  if (status === "unchanged") return `The knowledge index in ${file} is up to date.`;
  return `${status === "written" ? "Wrote" : "Updated"} the knowledge index in ${file}: sessions here read a rules file only when the task needs it.`;
}

/**
 * Set a repo up: write its first contract when it has none (an existing one is never changed), check it, and create
 * the Spec and Design issue types on GitHub. Returns the lines to print and whether all of it worked.
 */
export function setupRepo(repo) {
  const lines = [];
  const path = join(repo, CONTRACT_FILE);
  const isNew = !existsSync(path);
  if (isNew) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, FIRST_CONTRACT);
    lines.push(`Wrote ${CONTRACT_FILE}, which turns on the spec workflow.`);
  } else lines.push(`${CONTRACT_FILE} already exists; left as it is.`);

  const { problems } = checkContract(repo);
  let ok = problems.length === 0;
  if (!ok) lines.push("The contract does not pass yet:", ...problems.map((p) => `- ${p}`));
  else if (!readContract(repo).contract.workflows.includes("spec")) lines.push(`To write specs here, add "spec" to its "workflows", and "openspecLocation": "${DEFAULT_OPENSPEC}".`);

  try {
    const { set } = syncTypes(repo, { fix: true });
    lines.push(set.length ? `Issue types created on GitHub: ${set.join(", ")}.` : "The Spec and Design issue types are already on GitHub.");
  } catch (err) {
    ok = false;
    lines.push(`The Spec and Design issue types are not on GitHub yet, so a spec can't be filed. ${err.message}`, "Then run setup again.");
  }

  if (isNew) lines.push(`Next: commit ${CONTRACT_FILE} and merge it. A spec can start once it is merged.`);
  return { ok, lines };
}
