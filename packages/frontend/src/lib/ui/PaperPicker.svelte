<script lang="ts">
	import { fly } from 'svelte/transition'
	import { onMount } from 'svelte'

	import { LETTER_STORIES, PAPERS, type PaperId } from '$lib/papers'

	interface Props {
		value: PaperId
		onselect: (paper: PaperId) => void
	}

	let { value = $bindable(), onselect }: Props = $props()

	let idx = $state(Math.max(0, PAPERS.findIndex((p) => p.id === value)))
	let current = $derived(PAPERS[idx])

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
	let stories = $state(shuffledStories().slice(0, PAPERS.length))

	function goto(n: number) {
		const len = PAPERS.length
		idx = Math.max(0, Math.min(len - 1, n))
	}
	function next() {
		goto(idx + 1)
	}
	function prev() {
		goto(idx - 1)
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
	<!-- horizontal reel: each paper = one full-width slide -->
	<div class="reel" style="transform: translateX(-{idx * 100}%);">
		{#each PAPERS as paper, i (paper.id)}
			<section class="slide" class:active={i === idx}>
				<!-- LEFT 40%: big index + title + theme + story -->
				<div class="left">
					{#if i === idx}
						<div class="text-block" in:fly={{ x: -30, duration: 600 }}>
							<div class="index">
								{String(i + 1).padStart(2, '0')}
								<span class="of">/ {String(PAPERS.length).padStart(2, '0')}</span>
							</div>
							<h2 class="title">
								{paper.name}
								<span class="title-en">{paper.nameEn ?? paper.id}</span>
							</h2>
							<p class="theme">{paper.theme}</p>
							<p class="story">{stories[i]}</p>
						</div>
					{:else}
						<div class="text-block placeholder">
							<div class="index muted">{String(i + 1).padStart(2, '0')}</div>
							<h2 class="title muted">{paper.name}</h2>
						</div>
					{/if}
				</div>

				<!-- RIGHT 60%: the image IS the select button (hover shows prompt, click selects) -->
				<div class="right">
					<button
						type="button"
						class="frame"
						class:active={i === idx}
						aria-pressed={i === idx}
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
			<span class="tot">/ {String(PAPERS.length).padStart(2, '0')}</span>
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

	.placeholder {
		opacity: 0.35;
	}
	.muted {
		color: var(--ui-text-1);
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
