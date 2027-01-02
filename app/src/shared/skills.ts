// The botalot skills the app can summon a dragon for. The CLI that ships with the app is also a Claude Code plugin
// (.claude-plugin/plugin.json), so a dragon gets its skill in any realm, with nothing installed there.

/** Skills a dragon can be summoned for, by the name of their folder in the CLI's skills/. */
export type DragonSkill = 'write-spec'

/** The plugin's name, which Claude Code puts before each of its skills. */
export const SKILL_PLUGIN = 'botalot'

/** The opening prompt that starts a skill, so nobody has to type one. */
export function skillPrompt(skill: DragonSkill): string {
  return `/${SKILL_PLUGIN}:${skill}`
}
