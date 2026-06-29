<script lang="ts">
	import { getPaper, MAX_PAGES, type Rect } from '$lib/papers'

	interface Props {
		paper?: string
		text: string
	}

	let { paper, text }: Props = $props()

	let sheet = $derived(getPaper(paper))
	let region = $derived(sheet.write[0])
	let vertical = $derived(sheet.direction === 'vertical')

	// line pitch (% of paper HEIGHT) from drawn lines, else default.
	// Vertical brown-branch: doubled column pitch per user request.
	let linePitch = $derived.by(() => {
		const ls = sheet.lines
		if (ls.length >= 2) {
			const sorted = [...ls].sort((a, b) => a - b)
			let sum = 0
			for (let i = 1; i < sorted.length; i++) sum += sorted[i] - sorted[i - 1]
			return sum / (sorted.length - 1)
		}
		return vertical ? 8.5 : 5.5
	})

	// font size (% of paper WIDTH). char height ~ fontSize (in height% it's fontSize/aspect).
	// Uses each paper's own fontScale so glyph size is tunable per-sheet WITHOUT
	// touching any coordinate: linePitch (→ positions, chars-per-page) stays fixed,
	// only the rendered glyph size within its cell changes.
	let fontSize = $derived(+(linePitch * (sheet.fontScale ?? 0.62)).toFixed(2))

	const ASPECT: Record<string, number> = {
		cream: 1620 / 1080,
		'purple-star': 1024 / 725,
		'brown-bird': 1542 / 1024,
		'brown-branch': 800 / 566,
	}
	let aspect = $derived(ASPECT[sheet.id] ?? 1.5)

	// Convert a width-% value to height-% (paper displayed at width W, height W*aspect).
	// height% of the image = (widthUnit / W) / aspect * 100... simpler: 1 width% = aspect height%? No.
	// Image is W x (W*aspect). x in % = px/W*100. y in % = px/(W*aspect)*100.
	// So a length L (px): as width% = L/W*100; as height% = L/(W*aspect)*100 = (L/W*100)/aspect.
	function wToH(widthPct: number) {
		return widthPct / aspect
	}
	function hToW(heightPct: number) {
		return heightPct * aspect
	}

	// Does a char box (cx%, cy%, cw width%, ch height%) overlap any avoid rect?
	function inAvoid(cx: number, cy: number, cw: number, ch: number): boolean {
		for (const a of sheet.avoid) {
			if (cx < a.x + a.w && cx + cw > a.x && cy < a.y + a.h && cy + ch > a.y) return true
		}
		return false
	}

	// Compute character positions per page, skipping avoid regions.
	type Placed = { ch: string; x: number; y: number }

	// split text into pages of placed characters
	type PagePlaced = { placed: Placed[] }
	function layoutAll() {
		const chars = text.replace(/\r/g, '').split('')
		const out: PagePlaced[] = []
		let idx = 0
		let guard = 0
		while (idx < chars.length && guard++ < 30) {
			const res = layoutPageWithIdx(chars, idx)
			out.push({ placed: res.placed })
			// guard against infinite loop: if a page placed nothing and idx didn't advance
			if (res.nextIdx <= idx) break
			idx = res.nextIdx
		}
		return out.length ? out : [{ placed: [] }]
	}
	function layoutPageWithIdx(chars: string[], startIdx: number): { placed: Placed[]; nextIdx: number } {
		const placed: Placed[] = []
		const charW = fontSize
		const charH = wToH(fontSize)
		let idx = startIdx

		if (vertical) {
			let col = 0
			outer: while (idx < chars.length) {
				// vertical: columns right-to-left; nudge content rightward per user request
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
					if (!inAvoid(colX, cy, linePitch, charH)) {
						placed.push({ ch, x: colX, y: cy })
					}
					row++
					idx++
				}
			}
		} else {
			let row = 0
			// Latin glyphs are narrower than CJK — render them on a tighter step so
			// English text doesn't look overly spaced. CJK keeps its full grid step
			// (charW), so all Chinese positions/line-breaks are unchanged.
			const stepOf = (ch: string) => (/[A-Za-z0-9.,;:'"!?()\- ]/.test(ch) ? charW * 0.5 : charW)
			outerH: while (idx < chars.length) {
				const cy = region.y + row * linePitch
				// stop when the full row (glyph sits at row bottom) would exceed region
				if (cy + linePitch > region.y + region.h) break
				let cursor = region.x
				while (idx < chars.length) {
					const ch = chars[idx]
					const step = stepOf(ch)
					const cx = cursor
					// wrap when the NEXT cell would exceed the writing region
					if (cx + step > region.x + region.w) {
						row++
						continue outerH
					}
					if (ch === '\n') {
						idx++
						row++
						continue outerH
					}
					if (!inAvoid(cx, cy, step, charH)) {
						// sit the glyph on the ruling line: top = row bottom - char height
						placed.push({ ch, x: cx, y: cy + linePitch - charH })
					}
					cursor += step
					idx++
				}
			}
		}
		return { placed, nextIdx: idx }
	}

	// use corrected pagination
	// hard cap: never render more than MAX_PAGES sheets (text beyond is dropped)
	let pagesPlaced = $derived(layoutAll().slice(0, MAX_PAGES))
</script>

<!--
	JS per-character layout. Each glyph is absolutely positioned at its
	computed (x%, y%). Characters falling in an `avoid` rect are skipped, so
	text flows precisely around ornaments. Horizontal: left-to-right rows;
	vertical: right-to-left columns. Overflow starts a new COMPLETE sheet.
	②'s drawn `lines` set the row pitch so glyphs nest on the ruling.
-->
<div class="pages {sheet.direction}">
	{#each pagesPlaced as page, i (i)}
		<div
			class="sheet"
			style="
				color:{sheet.textColor};
				aspect-ratio:1 / {aspect};
				background-image:url('{sheet.img}');
				--fsize:{fontSize}cqw;
			"
		>
			{#each page.placed as p, j (j)}
				<span class="glyph" style="left:{p.x}%;top:{p.y}%;">{p.ch}</span>
			{/each}
		</div>
	{/each}
</div>

<style>
	.pages {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: 100%;
		/* breathing room before the copy/button row so it's not glued to the sheet */
		margin-bottom: 1.5rem;
	}

	.sheet {
		container-type: inline-size;
		position: relative;
		width: 100%;
		background-size: 100% 100%;
		background-position: top left;
		background-repeat: no-repeat;
		border-radius: var(--ui-border-radius);
		box-shadow: 0 3px 12px rgba(58, 46, 31, 0.22);
		font-family: var(--ui-font-hand);
		overflow: hidden;
	}

	.glyph {
		position: absolute;
		font-size: var(--fsize);
		line-height: 1;
		white-space: nowrap;
	}

	.pages.vertical .glyph {
		writing-mode: vertical-rl;
		text-orientation: upright;
	}
</style>
