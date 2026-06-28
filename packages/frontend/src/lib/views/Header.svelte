<script lang="ts">
	import { status } from '$lib/stores/status'

	function reset() {
		window.location.reload()
	}
</script>

<header>
	<a onclick={reset} href="/">
		{#if $status === null}
			<!-- waiting for status to load to avoid flashing default logo -->
		{:else if $status.theme_image}
			<img alt="logo" src={$status.theme_image} />
		{:else}
			<h1 class="logo-text">一瞬筏</h1>
		{/if}
	</a>
</header>

<style>
	a {
		border: none;
	}

	header {
		text-align: center;
		margin-top: 3rem;
		margin-bottom: 2rem;
	}

	img {
		object-fit: contain;
	}

	.logo-text {
		margin: 0;
		font-family: var(--ui-font-hand);
		font-size: 4.5rem;
		font-weight: normal;
		letter-spacing: 0.15em;
		color: var(--ui-text-0);
		line-height: 1;
	}

	@media screen and (max-width: 30rem) {
		header {
			margin-top: 1rem;
			margin-bottom: 1rem;
		}

		header img {
			max-height: 4rem;
		}

		.logo-text {
			font-size: 3rem;
		}
	}

	header img {
		width: 100%;
		max-height: 8rem;
		fill: currentColor;
	}
</style>
