<script lang="ts" module>
	export type NoteResult = {
		id: string
		password?: string
	}
</script>

<script lang="ts">
	import { t } from 'svelte-intl-precompile'
	import { status } from '$lib/stores/status'
	import Button from '$lib/ui/Button.svelte'
	import TextInput from '$lib/ui/TextInput.svelte'
	import QR from './QR.svelte'

	interface Props {
		result: NoteResult
	}

	let { result }: Props = $props()

	let url = $derived.by(() => {
		let url = `${window.location.origin}/note/${result.id}`
		if (result.password) url += `#${result.password}`
		return url
	})

	function reset() {
		window.location.reload()
	}
</script>

<div class="result-card">
	<TextInput
		type="text"
		readonly
		label={$t('common.share_link')}
		value={url}
		copy
		data-testid="share-link"
	/>

	<div class="qr-wrap">
		<QR value={url} />
	</div>

	{#if $status?.theme_new_note_notice}
		<p>
			{@html $t('home.new_note_notice')}
		</p>
	{/if}
	<br />
	<Button onclick={reset}>{$t('home.new_note')}</Button>
</div>

<style>
	.result-card {
		border: 2px solid var(--ui-bg-2);
		border-radius: var(--ui-border-radius);
		background: var(--ui-bg-0-85);
		padding: 1.2rem;
		margin-top: 1rem;
	}

	.qr-wrap {
		width: min(12rem, 100%);
		margin: 1rem auto;
	}
</style>
