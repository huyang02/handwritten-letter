<script lang="ts">
	import { getPaper, MAX_PAGES } from '$lib/papers'
	import {
		layoutPage as layoutPageShared,
		paperAspect,
		paperFontSize,
		paperLinePitch,
		type Placed,
	} from '$lib/paper-layout'

	interface Props {
		paper?: string
		text: string
	}

	let { paper, text }: Props = $props()

	let sheet = $derived(getPaper(paper))

	// Layout math lives once in paper-layout.ts; the renderer reuses it so the
	// page-count preview can never diverge from what is actually drawn.
	let linePitch = $derived(paperLinePitch(sheet))
	let fontSize = $derived(paperFontSize(sheet))
	let aspect = $derived(paperAspect(sheet))

	// split text into pages of placed characters (hard cap: MAX_PAGES sheets)
	type PagePlaced = { placed: Placed[] }
	function layoutAll() {
		const chars = text.replace(/\r/g, '').split('')
		const out: PagePlaced[] = []
		let idx = 0
		let guard = 0
		while (idx < chars.length && guard++ < 30) {
			const res = layoutPageShared(sheet, chars, idx)
			out.push({ placed: res.placed })
			// guard against infinite loop: if a page placed nothing and idx didn't advance
			if (res.nextIdx <= idx) break
			idx = res.nextIdx
		}
		return out.length ? out : [{ placed: [] }]
	}

	// hard cap: never render more than MAX_PAGES sheets (text beyond is dropped)
	let pagesPlaced = $derived(layoutAll().slice(0, MAX_PAGES))
</script>

<!--
	JS per-character layout. Each glyph is absolutely positioned at its
	computed (x%, y%). Characters falling in an `avoid` rect are skipped, so
	text flows precisely around ornaments. Horizontal: left-to-right rows;
	vertical: right-to-left columns. Overflow starts a new COMPLETE sheet.
	②'s drawn `lines` set the row pitch so glyphs nest on the ruling.
	The layout itself lives in paper-layout.ts and is shared with the
	page-count preview so the two never drift apart.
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
