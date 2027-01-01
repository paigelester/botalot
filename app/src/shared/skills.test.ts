import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SKILL_PLUGIN, skillPrompt } from './skills.ts'

const cli = new URL('../../../', import.meta.url)

test('a skill prompt names a skill that the CLI ships in the plugin of that name', () => {
  const manifest = JSON.parse(readFileSync(new URL('.claude-plugin/plugin.json', cli), 'utf8')) as { name: string }
  assert.equal(manifest.name, SKILL_PLUGIN)
  assert.equal(skillPrompt('write-spec'), '/botalot:write-spec')
  assert.ok(existsSync(new URL('skills/write-spec/SKILL.md', cli)))
})

test('the packaged app carries the plugin manifest beside the skills', () => {
  const config = readFileSync(new URL('../../electron-builder.yml', import.meta.url), 'utf8')
  assert.match(config, /- \.claude-plugin\/\*\*/)
  assert.match(config, /- skills\/\*\*/)
  // The hook that puts approvals to the human.
  assert.match(config, /- hooks\/\*\*\n\s+- workflows/)
})
