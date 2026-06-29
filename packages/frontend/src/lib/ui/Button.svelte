<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements'

	interface Props {
		children?: import('svelte').Snippet
	}

	let { children, ...rest }: HTMLButtonAttributes & Props = $props()
</script>

<button {...rest}>{@render children?.()}</button>

<style>
	button {
		width: auto;
		display: inline-block;
		padding: 0.25rem 2.5rem;
		border: 2px solid var(--ui-clr-primary);
		border-radius: var(--ui-border-radius);
		background: var(--ui-clr-primary);
		color: #fff8ec;
		outline: none;
		cursor: pointer;
		height: 2.5rem;
		font-family: var(--ui-font-hand);
		font-size: 1.2rem;
		letter-spacing: 0.05em;
		transition: var(--ui-anim);
	}

	button:hover {
		background: var(--ui-clr-primary-alt);
		border-color: var(--ui-clr-primary-alt);
	}

	button:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}
</style>
