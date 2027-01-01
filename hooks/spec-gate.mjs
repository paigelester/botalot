// Runs before each shell command of a session that has the botalot plugin. An approval in the spec workflow becomes
// Claude Code's own yes or no question to the human, so Claude can't give it for them.
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "botalot.mjs");

const sameFile = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);

/** What to do with a command: { decision, reason }, or null to leave it to Claude Code's usual rules. */
export function gate(command) {
  const step = command.match(/\bspec["']?\s+["']?(approve|file|retry)\b["']?\s*["']?([\w-]*)/);
  if (step && /botalot/i.test(command)) {
    const [, action, change] = step;
    const design = /--design\b/.test(command) ? "a design ticket too" : "no design ticket";
    const reason = {
      approve: `Approve the proposal and spec for "${change}", with ${design}?`,
      file: `Put the tickets for "${change}" on GitHub?`,
      retry: `The checks for "${change}" failed three times. Let Claude try three more?`,
    }[action];
    return { decision: "ask", reason };
  }
  // Only this exact shape runs unasked: one command, this very CLI, and arguments the shell can't read anything into.
  const plain = command.trim().match(/^node "([^"$`\n]+)" spec (?:create|check|status)((?: (?:[\w.-]+|"[^"$`\\!\n]*"))*)$/);
  if (plain && sameFile(resolve(plain[1]), CLI)) return { decision: "allow", reason: "A step of Botalot's spec workflow." };
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const verdict = gate(String(JSON.parse(input).tool_input?.command ?? ""));
  if (verdict) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: verdict.decision, permissionDecisionReason: verdict.reason } }));
}
