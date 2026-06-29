<script lang="ts" module>
	export type DecryptedNote = Omit<NotePublic, 'contents'> & { contents: any }

	function saveAs(file: File) {
		const url = window.URL.createObjectURL(file)
		const a = document.createElement('a')
		a.style.display = 'none'
		a.href = url
		a.download = file.name
		document.body.appendChild(a)
		a.click()
		window.URL.revokeObjectURL(url)
		a.remove()
	}
</script>

<script lang="ts">
	import prettyBytes from 'pretty-bytes'
	import { t } from 'svelte-intl-precompile'

	import PaperSheet from '$lib/ui/PaperSheet.svelte'
	import Button from '$lib/ui/Button.svelte'
	import { copy } from '$lib/utils'
	import type { FileDTO, NotePublic } from 'cryptgeon/shared'

	interface Props {
		note: DecryptedNote
	}

	let { note }: Props = $props()

	const RE_URL = /[A-Za-z]+:\/\/([A-Z a-z0-9\-._~:\/?#\[\]@!$&'()*+,;%=])+/g
	let files: FileDTO[] = $state([])

	async function downloadFile(file: FileDTO) {
		// @ts-ignore
		const f = new File([file.contents], file.name, {
			type: file.type,
		})
		saveAs(f)
	}

	$effect(() => {
		if (note.meta.type === 'file') {
			files = note.contents
		}
	})
	let download = $derived(() => {
		for (const file of files) {
			downloadFile(file)
		}
	})
	let links = $derived(typeof note.contents === 'string' ? note.contents.match(RE_URL) : [])
</script>

<p class="error-text">{@html $t('show.warning_will_not_see_again')}</p>
<div data-testid="result">
	{#if note.meta.type === 'text'}
		<PaperSheet paper={note.meta.paper} text={note.contents} />
		<Button onclick={() => copy(note.contents)}>{$t('common.copy_clipboard')}</Button>

		{#if links && links.length}
			<div class="links">
				{$t('show.links_found')}
				<ul>
					{#each links as link}
						<li>
							<a href={link} target="_blank" rel="noopener noreferrer">{link}</a>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	{:else}
		{#each files as file}
			<div class="note file">
				<button onclick={() => downloadFile(file)}>
					<b>↓ {file.name}</b>
				</button>
				<small> {file.type} － {prettyBytes(file.size)}</small>
			</div>
			{#if file.type.startsWith('image/')}
				{#key file.name}
					<img
						src={URL.createObjectURL(
							new File([file.contents as unknown as BlobPart], file.name, { type: file.type }),
						)}
						alt={file.name}
						class="preview"
					/>
				{/key}
			{/if}
		{/each}
		<Button onclick={download}>{$t('show.download_all')}</Button>
	{/if}
</div>

<style>
	/* PaperSheet handles the text-note look; these cover the file cards. */
	.note b {
		cursor: pointer;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* File cards keep the bordered-box look */
	.note.file {
		width: 100%;
		margin: 0 0 0.5rem 0;
		border: 2px solid var(--ui-bg-1);
		border-radius: var(--ui-border-radius);
		outline: none;
		padding: 0.5rem;
	}

	.note.file small {
		padding-left: 1rem;
	}

	.links {
		margin-top: 2rem;
	}
	.links ul {
		margin: 0;
		padding: 0;
		margin-top: 0.5rem;
		padding-left: 1rem;
		list-style: square;
	}

	.links ul li {
		margin-bottom: 0.5rem;
		word-wrap: break-word;
	}

	.preview {
		display: block;
		max-width: 100%;
		max-height: 60vh;
		margin-bottom: 0.5rem;
		border-radius: var(--ui-border-radius);
		border: 2px solid var(--ui-bg-1);
	}
</style>
