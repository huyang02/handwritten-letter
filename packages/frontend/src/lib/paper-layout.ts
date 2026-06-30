/**
 * Single source of truth for the per-character paper layout.
 *
 * Both the renderer (PaperSheet.svelte) and the page-count / tooLong check
 * (Create.svelte) MUST use these helpers, so the input-box "how many pages"
 * preview can never drift from what is actually drawn on screen.
 *
 * Everything is computed in the same % coordinate space PaperSheet uses:
 *   - linePitch  : % of paper HEIGHT between rows (vertical → column pitch)
 *   - fontSize   : % of paper WIDTH (glyph width); height% = fontSize / aspect
 *   - avoid      : skip / wrap around ornament rects, never drop a glyph
 *
 * See papers.ts for the Paper / Rect definitions.
 */
import type { Paper, Rect } from './papers'

// paper image aspect ratios (h/w) — kept in sync with PaperSheet
const ASPECT: Record<string, number> = {
	cream: 1620 / 1080,
	'purple-star': 1024 / 725,
	'brown-bird': 1542 / 1024,
	'brown-branch': 800 / 566,
}

export type Placed = { ch: string; x: number; y: number }

/** paper height/width aspect ratio used by the layout. */
export function paperAspect(paper: Paper): number {
	return ASPECT[paper.id] ?? 1.5
}

/** row/column pitch (% of paper HEIGHT), from drawn lines or a default. */
export function paperLinePitch(paper: Paper): number {
	const ls = paper.lines
	const vertical = paper.direction === 'vertical'
	if (ls.length >= 2) {
		const sorted = [...ls].sort((a, b) => a - b)
		let sum = 0
		for (let i = 1; i < sorted.length; i++) sum += sorted[i] - sorted[i - 1]
		return sum / (sorted.length - 1)
	}
	return vertical ? 8.5 : 5.5
}

/** glyph size (% of paper WIDTH). */
export function paperFontSize(paper: Paper): number {
	return +(paperLinePitch(paper) * (paper.fontScale ?? 0.62)).toFixed(2)
}

// 1 width% = (1/aspect) height%  (image is W x W*aspect)
function wToH(widthPct: number, aspect: number) {
	return widthPct / aspect
}

// Does a char box overlap any avoid rect?
function inAvoid(avoids: Rect[], cx: number, cy: number, cw: number, ch: number): boolean {
	for (const a of avoids) {
		if (cx < a.x + a.w && cx + cw > a.x && cy < a.y + a.h && cy + ch > a.y) return true
	}
	return false
}

/**
 * Lay out as many characters as fit on ONE sheet, starting at `startIdx`.
 * Mirrors PaperSheet exactly: horizontal = left-to-right rows that wrap and
 * step past ornaments; vertical = right-to-left columns that wrap to the next
 * column when they hit an ornament. Returns the placed glyphs and the index of
 * the first character that did NOT fit (so callers can start the next page).
 */
export function layoutPage(
	paper: Paper,
	chars: string[],
	startIdx: number,
): { placed: Placed[]; nextIdx: number } {
	const region = paper.write[0]
	const avoids = paper.avoid
	const vertical = paper.direction === 'vertical'
	const aspect = paperAspect(paper)
	const linePitch = paperLinePitch(paper)
	const fontSize = paperFontSize(paper)
	const charW = fontSize
	const charH = wToH(fontSize, aspect)

	const placed: Placed[] = []
	let idx = startIdx

	if (vertical) {
		let col = 0
		outer: while (idx < chars.length) {
			// columns right-to-left; nudge content rightward per user request
			const colX = region.x + region.w - (col + 1) * linePitch + linePitch * 0.1
			if (colX < region.x) break
			let row = 0
			while (idx < chars.length) {
				const cy = region.y + row * charH
				if (cy + charH > region.y + region.h) {
					col++
					continue outer
				}
				const ch = chars[idx]
				if (ch === '\n') {
					idx++
					col++
					continue outer
				}
				// hitting an ornament ends this column; the char is retried on the
				// next column, never dropped.
				if (inAvoid(avoids, colX, cy, linePitch, charH)) {
					col++
					continue outer
				}
				placed.push({ ch, x: colX, y: cy })
				row++
				idx++
			}
		}
	} else {
		let row = 0
		// Latin glyphs render on a tighter step than CJK.
		const stepOf = (ch: string) => (/[A-Za-z0-9.,;:'"!?()\- ]/.test(ch) ? charW * 0.5 : charW)
		outerH: while (idx < chars.length) {
			const cy = region.y + row * linePitch
			if (cy + linePitch > region.y + region.h) break
			let cursor = region.x
			while (idx < chars.length) {
				const ch = chars[idx]
				const step = stepOf(ch)
				const cx = cursor
				if (cx + step > region.x + region.w) {
					row++
					continue outerH
				}
				if (ch === '\n') {
					idx++
					row++
					continue outerH
				}
				// hitting an ornament: jump past its right edge and retry the same
				// char, so text flows around it instead of being dropped.
				if (inAvoid(avoids, cx, cy, step, charH)) {
					let edge = cx
					for (const a of avoids) {
						if (cx < a.x + a.w && cx + step > a.x && cy < a.y + a.h && cy + charH > a.y) {
							edge = Math.max(edge, a.x + a.w)
						}
					}
					cursor = edge
					continue
				}
				placed.push({ ch, x: cx, y: cy + linePitch - charH })
				cursor += step
				idx++
			}
		}
	}
	return { placed, nextIdx: idx }
}
