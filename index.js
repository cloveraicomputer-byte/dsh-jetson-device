/**
 * dsh-jetson-device — Jetson device-runtime skill pack for DeepSeek Harness.
 *
 * Host-half plugin. It registers ONE skill provider named `jetson-device` with
 * the host's `skills` service and exposes the 14 `jetson-*` skills shipped in
 * this package's `skills/` directory (copied verbatim from NVIDIA's
 * NVIDIA-AI-IOT/jetson-device-skills, Apache-2.0). Each skill directory becomes
 * one skill:
 *
 *   - name        — the SKILL.md frontmatter `name` (falls back to the dir name)
 *   - description — the frontmatter `description` (YAML `>-` folded blocks are
 *                   joined into one line)
 *   - resourceBase — { kind: 'directory', path: <skill dir> } so the host's
 *                   `<skill_resources>` hint tells the model to resolve the
 *                   skill's `scripts/...` and `references/...` references
 *                   against the skill directory, which is exactly how the
 *                   upstream tree is laid out.
 *
 * Design constraints (verified against the host's dsh-skill source):
 *   - NO imports of @deepseek-ai/* packages. Profile bundles resolve only from
 *     the profile's node_modules, where dsh-skill / cordis are not installed.
 *     The provider is duck-typed against the `ctx.skills` service instead, so
 *     this file only needs node builtins.
 *   - The `skills` service is OPTIONAL and may mount later (preset scopes).
 *     Registration goes through a reactive `ctx.inject(['skills'], …)` child
 *     fiber, the same pattern dsh-remote uses, so the provider waits while the
 *     service is absent and re-registers when it appears.
 *   - Candidates are validated exactly like the host's filesystem provider:
 *     kebab-case name, non-empty string description, both invocation booleans,
 *     finite rank, provider name echoed back.
 *
 * Rank 300 (the host's "custom" rank) so a same-named skill in the user's
 * project (.dsh/.agents, rank 100/200) or user roots (400/500) still wins.
 *
 * Complements dsh-jetson-bsp (host-side BSP customization / flashing): this
 * pack covers the LIVE device side — diagnostics, memory, LLM serving &
 * benchmarking, package selection, and video codec workflows.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Plugin identity for cordis.yml rows. */
export const name = 'dsh-jetson-device'
/** Services required before mounting. `skills` is read reactively, not hard. */
export const inject = []

/** Provider name echoed on every candidate/definition. */
export const PROVIDER_NAME = 'jetson-device'
/** Custom-rank tier; project/user skill roots outrank this package. */
export const PROVIDER_RANK = 300
/** Skill source label reported to the registry. */
export const PROVIDER_SOURCE = 'custom'
/** Max SKILL.md bytes parsed (the host's filesystem provider uses 256 KiB). */
const MAX_SKILL_BYTES = 256 * 1024
/** SKILL_NAME grammar from the host registry. */
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

const HERE = dirname(fileURLToPath(import.meta.url))
/** Root of the skill tree shipped inside this package. */
const SKILLS_ROOT = join(HERE, 'skills')

/**
 * Parse the leading YAML frontmatter of a SKILL.md.
 *
 * Deliberately minimal: the host's dsh-skill provider uses the full `yaml`
 * parser, but this package must not add a runtime dependency, and the upstream
 * jetson-device-skills frontmatter only ever uses these shapes:
 *   key: value            (single line, possibly quoted)
 *   key: >-               (folded block scalar; continuation lines indented)
 *   key:                  (nested block, e.g. metadata: with indented children)
 * Returns { data, body } or null when no frontmatter is present.
 *
 * Nested block mappings (e.g. `metadata:` with indented children) are parsed
 * into nested objects one level deep, so the upstream skills' metadata block
 * (author / tags / languages / data-classification) survives into the
 * definition.
 */
function parseFrontmatter(raw) {
	const lines = raw.split('\n')
	if (lines[0].trim() !== '---') return null
	let end = -1
	for (let i = 1; i < lines.length; i++) {
		if (lines[i].trim() === '---') { end = i; break }
	}
	if (end === -1) return null
	const data = {}
	let key = null
	let folded = null
	let nestedKey = null
	for (let i = 1; i < end; i++) {
		const line = lines[i]
		if (folded !== null) {
			// Continuation of a `>-` block: indented lines belong to it.
			if (/^\s/.test(line) && line.trim() !== '') {
				folded.push(line.trim())
				continue
			}
			data[key] = folded.join(' ')
			folded = null
			key = null
		}
		if (/^\s/.test(line)) {
			// Indented `key: value` under a block key: the first such key
			// creates the nested object, later sibling keys extend it.
			const m = /^\s+([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
			if (m !== null && key !== null && (data[key] === '' || typeof data[key] === 'object')) {
				if (data[key] === '') data[key] = {}
				nestedKey = m[1]
				const v = m[2].trim()
				if (v === '') {
					data[key][m[1]] = ''
				} else if (v.startsWith('[') && v.endsWith(']')) {
					// Inline YAML list: `tags: [a, b, c]`
					const inner = v.slice(1, -1).trim()
					data[key][m[1]] = inner === '' ? [] : inner.split(',').map((s) => unquote(s.trim()))
				} else {
					data[key][m[1]] = unquote(v)
				}
				continue
			}
			// Deeper-indented list item (`  - tag`) under the current nested key.
			const li = /^\s{2,}-\s*(.*)$/.exec(line)
			if (li !== null && key !== null && typeof data[key] === 'object' && nestedKey !== null) {
				if (!Array.isArray(data[key][nestedKey])) data[key][nestedKey] = []
				data[key][nestedKey].push(unquote(li[1].trim()))
			}
			continue
		}
		const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
		if (m === null) continue
		key = m[1]
		nestedKey = null
		const rest = m[2]
		if (rest === '>-' || rest === '>' || rest === '|-' || rest === '|') {
			folded = []
			continue
		}
		data[key] = rest === '' ? '' : unquote(rest)
	}
	if (folded !== null && key !== null) data[key] = folded.join(' ')
	return { data, body: lines.slice(end + 1).join('\n').trim() }
}

function unquote(value) {
	if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
		return value.slice(1, -1)
	}
	return value
}

/**
 * Read one skill directory's SKILL.md into a registry candidate.
 * @returns the candidate, or null when the file is missing/unreadable/invalid.
 */
function readSkill(skillDir) {
	const skillFile = join(skillDir, 'SKILL.md')
	let raw
	try {
		const st = statSync(skillFile)
		if (!st.isFile() || st.size > MAX_SKILL_BYTES) return null
		raw = readFileSync(skillFile, 'utf8')
	} catch {
		return null
	}
	const parsed = parseFrontmatter(raw)
	if (parsed === null) return null
	const dirName = skillDir.slice(SKILLS_ROOT.length + 1).split(/[\\/]/)[0]
	const skillName = typeof parsed.data.name === 'string' && SKILL_NAME.test(parsed.data.name)
		? parsed.data.name
		: dirName
	if (!SKILL_NAME.test(skillName)) return null
	const description = typeof parsed.data.description === 'string' ? parsed.data.description.trim() : ''
	if (description === '') return null
	return {
		name: skillName,
		description,
		invocation: { modelInvocable: true, userInvocable: true },
		source: PROVIDER_SOURCE,
		provider: PROVIDER_NAME,
		rank: PROVIDER_RANK,
		locator: { path: skillFile, directory: skillDir },
		resourceBase: { kind: 'directory', path: skillDir },
		path: skillFile,
		...(typeof parsed.data.metadata === 'object' && parsed.data.metadata !== null && !Array.isArray(parsed.data.metadata)
			? { metadata: parsed.data.metadata }
			: {}),
	}
}

/** Scan the package's skills/ directory (one level deep) for candidates. */
function discover() {
	let entries
	try {
		entries = readdirSync(SKILLS_ROOT, { withFileTypes: true })
	} catch {
		return []
	}
	const candidates = []
	for (const entry of entries) {
		if (!entry.isDirectory()) continue
		const candidate = readSkill(join(SKILLS_ROOT, entry.name))
		if (candidate !== null) candidates.push(candidate)
	}
	return candidates
}

/** The duck-typed provider handed to skills.registerProvider(). */
function createProvider() {
	return {
		name: PROVIDER_NAME,
		async list() {
			return { candidates: discover(), complete: true }
		},
		async get(candidate) {
			const path = candidate?.locator?.path
			if (typeof path !== 'string') return undefined
			let raw
			try {
				const st = statSync(path)
				if (!st.isFile() || st.size > MAX_SKILL_BYTES) return undefined
				raw = readFileSync(path, 'utf8')
			} catch {
				return undefined
			}
			const parsed = parseFrontmatter(raw)
			if (parsed === null) return undefined
			const description = typeof parsed.data.description === 'string' ? parsed.data.description.trim() : ''
			if (description === '') return undefined
			const definition = {
				name: candidate.name,
				description,
				invocation: { modelInvocable: true, userInvocable: true },
				source: candidate.source,
				provider: PROVIDER_NAME,
				resourceBase: candidate.resourceBase,
				path,
				content: parsed.body,
			}
			if (candidate.metadata !== undefined) definition.metadata = candidate.metadata
			return definition
		},
	}
}

/**
 * Register the provider on every `skills` service instance, reactively.
 * Mirrors dsh-remote's optional-service pattern: a child fiber waits while the
 * service is absent and Cordis re-runs the callback when a restarted service
 * appears.
 */
export function apply(ctx) {
	let disposed = false
	const register = (inner) => {
		if (disposed) return
		const skills = typeof inner.get === 'function' ? inner.get('skills') : inner.skills
		if (typeof skills?.registerProvider !== 'function') return
		skills.registerProvider(() => createProvider())
	}
	if (typeof ctx.inject === 'function') ctx.inject(['skills'], register)
	else register(ctx)
}