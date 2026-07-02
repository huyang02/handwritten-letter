<script lang="ts">
	import { onMount } from 'svelte'

	import { LETTER_STORIES, PAPERS, type PaperId } from '$lib/papers'

	interface Props {
		value: PaperId
		onselect: (paper: PaperId) => void
	}

	let { value = $bindable(), onselect }: Props = $props()

	let idx = $state(Math.max(0, PAPERS.findIndex((p) => p.id === value)))
	let current = $derived(PAPERS[idx])

	// --- seamless infinite carousel ---
	// Render N+2 slides: [clone(last), ...real(0..N-1), clone(first)].
	// `pos` is the physical reel position (0..N+1); real papers sit at pos 1..N.
	// Swiping past the end lands on a clone; once the slide animation finishes we
	// silently (no transition) snap `pos` back to the matching real paper, so the
	// loop looks continuous.
	const N = PAPERS.length
	let pos = $state(idx + 1) // start on the real paper (offset by the leading clone)
	let noTrans = $state(false) // disable transition only during the silent snap-back
	// pending silent snap-back target position, executed on transitionend
	let pendingSnap: number | null = null
	let reel: HTMLDivElement // bound to .reel for forced reflow during snap
	// ordered slide list with cloned boundaries
	let slides = $derived([PAPERS[N - 1], ...PAPERS, PAPERS[0]])
	// which real paper a slide slot maps to (for rendering keys/text)
	function paperAt(slot: number) {
		return slides[slot]
	}

	// each paper gets a stable random story on mount.
	// Shuffle once and take one per paper WITHOUT replacement, so the four
	// sheets never show the same story (and refresh still feels random).
	function shuffledStories(): string[] {
		const pool = [...LETTER_STORIES]
		for (let i = pool.length - 1; i > 0; i--) {
			const j = Math.floor(Math.random() * (i + 1))
			;[pool[i], pool[j]] = [pool[j], pool[i]]
		}
		return pool
	}
	let stories = $state(shuffledStories().slice(0, N))

	// move by delta; wrap is handled after landing on a clone (see settle).
	function goto(n: number) {
		// clamp-free: just move pos; clones handle the visual loop
		const target = n + 1 // +1 for leading clone offset
		if (target < 0 || target > N + 1) return
		pos = target
		idx = ((target - 1) % N + N) % N
	}
	function next() {
		pos += 1
		if (pos > N) {
			// landed on trailing clone (first paper visual).
			scheduleSnap(1) // snap pos back to real 1 after the transition ends
		} else {
			idx = pos - 1
		}
	}
	function prev() {
		pos -= 1
		if (pos < 1) {
			// landed on leading clone (last paper visual).
			scheduleSnap(N) // snap pos back to real N after the transition ends
		} else {
			idx = pos - 1
		}
	}
	// When we land on a clone we don't snap back on a guessed timer — we record
	// the target position and wait for the slide's CSS transition to actually
	// finish (transitionend), then snap `pos` with the transition disabled. idx
	// is updated at the snap so the LEFT text block reflects the real paper.
	function scheduleSnap(realPos: number) {
		pendingSnap = realPos
	}
	// fired by the reel's transitionend: if a snap-back is pending, execute it
	// with the transition disabled so the teleport is invisible. Only act on the
	// reel's OWN transform transition (child elements also fire transitionend
	// which bubbles up — ignore those). The snap is done entirely via direct DOM
	// manipulation to guarantee ordering: class off → forced reflow → transform
	// change, all synchronously, so the browser never animates the multi-page jump.
	function onReelTransitionEnd(e: TransitionEvent) {
		// only the reel's transform transition matters
		if (e.target !== reel || e.propertyName !== 'transform') return
		if (pendingSnap === null) return
		const realPos = pendingSnap
		pendingSnap = null
		// at the snap, also update idx so the LEFT text block matches the real paper
		idx = realPos - 1
		// disable transition + jump, in one synchronous block with a forced reflow
		reel.style.transition = 'none'
		reel.style.transform = `translateX(-${realPos * 100}%)`
		void reel.offsetHeight // force the style to compute synchronously
		pos = realPos
		// re-enable transition after the browser has painted the jump
		requestAnimationFrame(() => {
			reel.style.transition = ''
			noTrans = false
		})
	}

	// wheel -> switch whole slide (one notch = one paper), throttled.
	// Registered as non-passive so preventDefault works (Svelte's onwheel is passive).
	let wheelLock = false
	let viewport: HTMLDivElement
	function onWheel(e: WheelEvent) {
		e.preventDefault()
		if (wheelLock) return
		wheelLock = true
		if (e.deltaY > 0) next()
		else if (e.deltaY < 0) prev()
		setTimeout(() => (wheelLock = false), 700)
	}
	onMount(() => {
		viewport.addEventListener('wheel', onWheel, { passive: false })
		return () => viewport.removeEventListener('wheel', onWheel)
	})

	// keyboard arrows
	function onKey(e: KeyboardEvent) {
		if (e.key === 'ArrowRight') next()
		else if (e.key === 'ArrowLeft') prev()
	}

	// touch swipe (mobile)
	let touchX = 0
	let touchLock = false
	function onTouchStart(e: TouchEvent) {
		touchX = e.touches[0].clientX
	}
	function onTouchEnd(e: TouchEvent) {
		if (touchLock) return
		const dx = e.changedTouches[0].clientX - touchX
		if (Math.abs(dx) < 40) return
		touchLock = true
		if (dx < 0) next()
		else prev()
		setTimeout(() => (touchLock = false), 700)
	}

	function choose() {
		value = current.id
		onselect(current.id)
	}
</script>

<svelte:window onkeydown={onKey} />

<div
	bind:this={viewport}
	class="viewport"
	ontouchstart={onTouchStart}
	ontouchend={onTouchEnd}
	role="region"
	aria-label="选择信纸，滚动或左右键切换"
>
	<!-- horizontal reel: infinite carousel with cloned boundaries -->
	<div
		bind:this={reel}
		class="reel"
		class:notrans={noTrans}
		style="transform: translateX(-{pos * 100}%);"
		ontransitionend={onReelTransitionEnd}
	>
		{#each slides as paper, i (paper.id + '-' + i)}
			{@const realIdx = PAPERS.findIndex((p) => p.id === paper.id)}
			<section class="slide" class:active={i === pos}>
				<!-- LEFT 40%: big index + title + theme + story -->
				<!-- Always render the full text block for every slide (no {#if} swap),
				     so the silent snap-back never destroys/recreates it and the fly-in
				     animation never replays. Active vs. muted is pure CSS. -->
				<div class="left">
					<div class="text-block" class:active={i === pos}>
						<div class="index">
							{String(realIdx + 1).padStart(2, '0')}
							<span class="of">/ {String(N).padStart(2, '0')}</span>
						</div>
						<h2 class="title">
							{paper.name}
							<span class="title-en">{paper.nameEn ?? paper.id}</span>
						</h2>
						<p class="theme">{paper.theme}</p>
						<p class="story">
							{#each [...(stories[realIdx] ?? '')] as ch, j}
								<span
									class="char"
									class:animate={i >= 1 && i <= N}
									style="animation-delay:{j * 80}ms;"
								>{ch}</span>
							{/each}
						</p>
					</div>
				</div>

				<!-- RIGHT 60%: the image IS the select button (hover shows prompt, click selects) -->
				<div class="right">
					<button
						type="button"
						class="frame"
						class:active={i === pos}
						aria-pressed={i === pos}
						onclick={choose}
					>
						<img class="sheet-img" src={paper.img} alt={paper.name} draggable="false" />
						<span class="hover-prompt">就用此笺 · {paper.name} →</span>
					</button>
				</div>
			</section>
		{/each}
	</div>

	<!-- fixed footer: page number + dots + choose -->
	<footer class="dock">
		<div class="pageno">
			<span class="cur">{String(idx + 1).padStart(2, '0')}</span>
			<span class="tot">/ {String(N).padStart(2, '0')}</span>
		</div>

			<div class="dots">
				{#each PAPERS as paper, i (paper.id)}
					<button
						type="button"
						class="dot"
						class:active={i === idx}
						aria-label={`第 ${i + 1} 款 ${paper.name}`}
						onclick={() => goto(i)}
					></button>
				{/each}
			</div>
		</footer>
	</div>

<style>
	.viewport {
		position: fixed;
		inset: 0;
		width: 100vw;
		height: 100vh;
		overflow: hidden;
		touch-action: pan-y;
		z-index: 100;
		/* tint the site background image slightly for the picker screen */
		background-image: linear-gradient(var(--ui-bg-0-85), var(--ui-bg-0-85)),
			url('/papers/background.jpg');
		background-size: cover;
		background-position: center;
	}

	.reel {
		display: flex;
		width: 100%;
		height: 100%;
		transition: transform 700ms cubic-bezier(0.65, 0, 0.35, 1);
		will-change: transform;
	}
	/* disable transition for the silent snap-back after looping past a clone */
	.reel.notrans {
		transition: none;
	}

	/* each slide = one full viewport */
	.slide {
		flex: 0 0 100%;
		min-width: 0;
		width: 100vw;
		height: 100vh;
		display: flex;
		align-items: center;
		gap: 3rem;
		padding: 3rem 4rem 5rem;
		box-sizing: border-box;
	}

	/* LEFT 40% */
	.left {
		flex: 0 0 40%;
		display: flex;
		align-items: center;
		min-width: 0;
	}

	.text-block {
		max-width: 24rem;
	}
	/* non-active slides render muted (replaces the old placeholder/muted swap) */
	.text-block:not(.active) {
		opacity: 0.35;
	}
	/* on inactive slides, hide the extra detail so only the index+title read */
	.text-block:not(.active) .theme,
	.text-block:not(.active) .story {
		display: none;
	}

	.index {
		font-family: 'Fira Mono', monospace;
		font-size: 7rem;
		line-height: 1;
		font-weight: 700;
		color: var(--ui-clr-primary);
		letter-spacing: 0.02em;
		margin-bottom: 0.8rem;
	}
	.index .of {
		font-size: 1.3rem;
		color: var(--ui-text-1);
		letter-spacing: 0.2em;
	}

	.title {
		margin: 0 0 1rem;
		font-family: var(--ui-font-hand);
		font-size: 3rem;
		line-height: 1.1;
		letter-spacing: 0.06em;
		color: var(--ui-text-0);
		font-weight: normal;
		display: flex;
		align-items: baseline;
		gap: 0.8rem;
		flex-wrap: wrap;
	}
	.title-en {
		font-family: 'Fira Mono', monospace;
		font-size: 0.9rem;
		letter-spacing: 0.2em;
		color: var(--ui-text-1);
		text-transform: lowercase;
	}

	.theme {
		margin: 0 0 1.4rem;
		font-family: var(--ui-font-hand);
		font-size: 1.35rem;
		line-height: 1.6;
		color: var(--ui-text-1);
	}

	.story {
		margin: 0;
		font-family: var(--ui-font-hand);
		font-size: 1.2rem;
		line-height: 1.9;
		color: var(--ui-text-0);
		padding-top: 1.2rem;
		border-top: 1px solid var(--ui-bg-2);
	}
	/* per-character float-up fade-in. Only REAL slides (1..N) animate; the cloned
	   boundary slides (0 and N+1) render static so the 04↔01 snap doesn't replay
	   the animation a second time on the clone. */
	.story .char {
		display: inline-block;
	}
	.story .char.animate {
		opacity: 0;
		animation: char-float-up 0.5s cubic-bezier(0.22, 1, 0.36, 1) forwards;
	}
	@keyframes char-float-up {
		from {
			opacity: 0;
			transform: translateY(0.6em);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	/* RIGHT 60% */
	.right {
		flex: 0 0 calc(60% - 3rem);
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		max-width: 30rem;
		margin-left: auto;
	}

	.frame {
		position: relative;
		max-width: 100%;
		max-height: 100%;
		padding: 0;
		border: none;
		background: transparent;
		cursor: pointer;
		position: relative;
		transition: transform 400ms ease, filter 400ms ease;
	}

	.frame:not(.active) {
		filter: grayscale(0.4) opacity(0.7);
		transform: scale(0.92);
	}
	.frame.active {
		animation: float 5s ease-in-out infinite;
	}

	/* hover: lift + selected look, show the "就用此笺" prompt */
	.frame:hover {
		filter: none;
		transform: scale(1.02);
		box-shadow: 0 0 0 3px var(--ui-clr-primary);
		border-radius: var(--ui-border-radius);
	}

	.hover-prompt {
		position: absolute;
		bottom: 1rem;
		left: 50%;
		transform: translateX(-50%) translateY(0.5rem);
		padding: 0.35rem 1.2rem;
		background: var(--ui-clr-primary);
		color: #fff8ec;
		font-family: var(--ui-font-hand);
		font-size: 1.2rem;
		border-radius: var(--ui-border-radius);
		white-space: nowrap;
		opacity: 0;
		pointer-events: none;
		transition: opacity 250ms ease, transform 250ms ease;
		z-index: 2;
	}
	.frame:hover .hover-prompt {
		opacity: 1;
		transform: translateX(-50%) translateY(0);
	}

	.sheet-img {
		display: block;
		width: auto;
		max-width: 100%;
		max-height: 62vh;
		object-fit: contain;
		user-select: none;
		box-shadow: 0 12px 32px rgba(58, 46, 31, 0.35);
	}

	@keyframes float {
		0%,
		100% {
			transform: translateY(0) rotate(-0.4deg);
		}
		50% {
			transform: translateY(-8px) rotate(0.3deg);
		}
	}

	/* dock sits ABOVE the site footer (which is fixed at the very bottom),
	   centered, so it never overlaps the theme toggle / nav. */
	.dock {
		position: absolute;
		bottom: 3.5rem;
		left: 50%;
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1.2rem;
		padding: 0;
	}

	.pageno {
		font-family: 'Fira Mono', monospace;
		font-size: 1.3rem;
		color: var(--ui-text-1);
	}
	.pageno .cur {
		color: var(--ui-text-0);
		font-weight: 700;
	}
	.pageno .tot {
		font-size: 0.9rem;
		opacity: 0.6;
	}

	.dots {
		display: flex;
		gap: 0.5rem;
	}
	.dot {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		border: none;
		background: var(--ui-bg-2);
		cursor: pointer;
		transition: all 300ms ease;
		padding: 0;
	}
	.dot.active {
		width: 1.5rem;
		border-radius: 9999px;
		background: var(--ui-clr-primary);
	}

	@media screen and (max-width: 40rem) {
		.slide {
			flex-direction: column;
			justify-content: flex-start;
			padding-bottom: 4rem;
		}
		.left,
		.right {
			flex: 0 0 auto;
			width: 100%;
		}
		/* tuck the sheet right under the title text instead of vertically
		   centering, so it sits higher and clears the 01/04 dock below. */
		.right {
			align-items: flex-start;
		}
		.index {
			font-size: 3rem;
		}
		.title {
			font-size: 2.2rem;
		}
		.dock {
			flex-wrap: wrap;
			justify-content: center;
		}
		/* small screens: shrink the preview sheet further so it never overlaps
		   the 01/04 dock, and push the dock down toward the very bottom. */
		.sheet-img {
			max-height: 38vh;
		}
		.dock {
			bottom: 2rem;
		}
	}
</style>
