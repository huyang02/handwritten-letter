<script lang="ts">
	import { AES, Hex } from 'occulto'
	import { t } from 'svelte-intl-precompile'
	import { blur } from 'svelte/transition'

	import { status } from '$lib/stores/status'
	import { notify } from '$lib/toast'
	import AdvancedParameters from '$lib/ui/AdvancedParameters.svelte'
	import Button from '$lib/ui/Button.svelte'
	import FileUpload from '$lib/ui/FileUpload.svelte'
	import Loader from '$lib/ui/Loader.svelte'
	import MaxSize from '$lib/ui/MaxSize.svelte'
	import PastedFilesPreview from '$lib/ui/PastedFilesPreview.svelte'
	import PaperPicker from '$lib/ui/PaperPicker.svelte'
	import PaperSheet from '$lib/ui/PaperSheet.svelte'
	import Result, { type NoteResult } from '$lib/ui/NoteResult.svelte'
	import Switch from '$lib/ui/Switch.svelte'
	import TextArea from '$lib/ui/TextArea.svelte'
	import { DEFAULT_PAPER, INPUT_BG, MAX_PAGES, getPaper, type PaperId } from '$lib/papers'
	import { layoutPage } from '$lib/paper-layout'
	import { Adapters, API, PayloadToLargeError, type FileDTO, type Note } from 'cryptgeon/shared'

	let note: Note = $state({
		contents: '',
		meta: { type: 'text' },
		views: 1,
		expiration: 60,
	})
	let files: FileDTO[] = $state([])
	let result: NoteResult | null = $state(null)
	let advanced = $state(false)
	let isFile = $state(false)
	let timeExpiration = $state(false)
	let customPassword: string | null = $state(null)
	let description = $state('')
	let loading: string | null = $state(null)
	let isPasting = $state(false)
	let paper: PaperId = $state(DEFAULT_PAPER)
	let activePaper = $derived(getPaper(paper))
	// page count for the current text on the chosen paper.
	// Computed by ACTUALLY laying the text out with the same geometry the
	// renderer uses (paper-layout.ts), so this number — and the tooLong flag
	// derived from it — are identical to what is drawn on screen: every
	// hand-typed '\n', the CJK/Latin step difference, and wrapping around
	// ornaments are all accounted for. No formula approximation, so the
	// "exceeds 3 pages" warning can never disagree with the rendered sheets.
	let pageCount = $derived.by(() => {
		if (!note.contents || isFile) return 1
		const chars = note.contents.replace(/\r/g, '').split('')
		let idx = 0
		let pages = 0
		let guard = 0
		while (idx < chars.length && guard++ < MAX_PAGES + 1) {
			idx = layoutPage(activePaper, chars, idx).nextIdx
			pages++
		}
		return Math.max(1, pages)
	})
	let tooLong = $derived(!isFile && pageCount > MAX_PAGES)
	// Two-step flow for text notes: 0 = pick paper, 1 = write. File mode skips picking.
	let step = $state(0)

	// Reset to pick-paper whenever switching to text mode
	$effect(() => {
		if (!isFile) step = 0
	})

	$effect(() => {
		if (!advanced) {
			note.views = 1
			timeExpiration = false
		}
	})

	$effect(() => {
		description = $t('home.explanation', {
			values: {
				type: $t(timeExpiration ? 'common.minutes' : 'common.views', {
					values: { n: (timeExpiration ? note.expiration : note.views) ?? '?' },
				}),
			},
		})
	})

	$effect(() => {
		note.meta.type = isFile ? 'file' : 'text'
	})

	$effect(() => {
		if (!isFile) {
			note.contents = ''
		}
	})

	async function handlePaste(e: ClipboardEvent) {
		const data = e.clipboardData
		if (!data) return

		const raw: File[] = []

		if (data.files.length) {
			raw.push(...Array.from(data.files))
		}

		for (let i = 0; i < data.items.length; i++) {
			const item = data.items[i]
			if (item.kind === 'file') {
				const file = item.getAsFile()
				if (file) raw.push(file)
			}
		}

		if (raw.length === 0) return
		e.preventDefault()

		const seen = new Set<string>()
		const pasted: File[] = []
		for (const f of raw) {
			const key = `${f.name}|${f.size}`
			if (!seen.has(key)) {
				seen.add(key)
				pasted.push(f)
			}
		}

		isPasting = true

		const dtos: FileDTO[] = await Promise.all(
			pasted.map(async (file) => {
				const ext = file.name.includes('.') ? '' : `.${file.type.split('/')[1] || 'bin'}`
				const name =
					file.name || `pasted-file-${Date.now()}-${Math.round(Math.random() * 1000)}${ext}`
				const renamed = new File([file], name, { type: file.type })
				return {
					name: renamed.name,
					size: renamed.size,
					type: renamed.type,
					contents: new Uint8Array(await renamed.arrayBuffer()),
				}
			})
		)

		if (dtos.length > 0) {
			if (!isFile) isFile = true
			files = [...files, ...dtos]
		}

		isPasting = false
	}

	class EmptyContentError extends Error {}

	async function submit(e: SubmitEvent) {
		e.preventDefault()
		// guard: enforce 1-3 page limit on text notes
		if (!isFile && tooLong) return
		try {
			loading = $t('common.encrypting')

			const derived = customPassword && (await AES.derive(customPassword))
			const key = derived ? derived[0] : await AES.generateKey()

			const data: Note = {
				contents: '',
				meta: note.meta,
			}
			if (derived) data.meta.derivation = derived[1]
			// Only attach the paper for text notes — it's how the letter is shown.
			if (!isFile) data.meta.paper = paper
			if (isFile) {
				if (files.length === 0) throw new EmptyContentError()
				data.contents = await Adapters.Files.encrypt(files, key)
			} else {
				if (note.contents === '') throw new EmptyContentError()
				data.contents = await Adapters.Text.encrypt(note.contents, key)
			}
			if (timeExpiration) data.expiration = parseInt(note.expiration as any)
			else data.views = parseInt(note.views as any)

			loading = $t('common.uploading')
			const response = await API.create(data)
			result = {
				id: response.id,
				password: customPassword ? undefined : Hex.encode(key),
			}
			notify.success($t('home.messages.note_created'))
		} catch (e) {
			if (e instanceof PayloadToLargeError) {
				notify.error($t('home.errors.note_too_big'))
			} else if (e instanceof EmptyContentError) {
				notify.error($t('home.errors.empty_content'))
			} else {
				console.error(e)
				notify.error($t('home.errors.note_error'))
			}
		} finally {
			loading = null
		}
	}
</script>

{#if result}
	<Result {result} />
{:else if !isFile && step === 0}
	<p>
		{@html $status?.theme_text || $t('home.intro')}
	</p>
	<PaperPicker bind:value={paper} onselect={() => (step = 1)} />
	<div class="mode-row">
		{#if $status?.allow_files}
			<Switch
				data-testid="switch-file"
				class="file"
				label={$t('common.file')}
				bind:value={isFile}
			/>
		{/if}
	</div>
{:else}
	<p>
		{@html $status?.theme_text || $t('home.intro')}
	</p>
	<form onsubmit={submit} onpaste={handlePaste}>
		<fieldset disabled={loading !== null}>
			<div class="paste-indicator">
				{#if isPasting}
					<div class="pasting-overlay">
						<div class="pasting-spinner"></div>
						<span>{$t('home.pasting')}</span>
					</div>
				{/if}
				{#if isFile}
					<FileUpload data-testid="file-upload" label={$t('common.file')} bind:files />
				{:else}
					<div class="write-head">
						<small class="chosen">已选 · {activePaper.name}</small>
						<button type="button" class="re-pick" onclick={() => (step = 0)}>换信纸</button>
					</div>
					<TextArea
						data-testid="text-field"
						class="hand plum-input"
						label={$t('common.note')}
						bind:value={note.contents}
						placeholder="…… 落笔成书 ……"
						style="background-image:url('{INPUT_BG}');background-size:cover;background-position:center;background-blend-mode:soft-light;background-color:rgba(255,253,245,0.7);"
					/>
					{#if note.contents}
						<div class="live-preview">
							<small class="preview-label">
								预览 · {activePaper.name}
								<span class="page-count" class:over={tooLong}>（第 {Math.min(pageCount, MAX_PAGES)} / {MAX_PAGES} 页）</span>
							</small>
							<PaperSheet paper={paper} text={note.contents} />
							{#if tooLong}
								<p class="error-text page-warn">字数超过 {MAX_PAGES} 页，请精简后再寄出。</p>
							{:else}
								<div class="more-hint" aria-hidden="true">
									<span>︿</span>
									<small>下方仍有纸</small>
								</div>
							{/if}
						</div>
					{/if}
				{/if}

				<PastedFilesPreview bind:files />
			</div>

			<div class="bottom">
				{#if $status?.allow_files}
					<Switch
						data-testid="switch-file"
						class="file"
						label={$t('common.file')}
						bind:value={isFile}
					/>
				{/if}
				{#if $status?.allow_advanced}
					<Switch
						data-testid="switch-advanced"
						label={$t('common.advanced')}
						bind:value={advanced}
					/>
				{/if}
				<div class="grow"></div>
				<div class="tr">
					<small>{$t('common.max')}: <MaxSize /> </small>
					<br />
					<Button type="submit" disabled={tooLong}>{$t('common.create')}</Button>
				</div>
			</div>

			<p>
				<br />
				{#if loading}
					{loading} <Loader />
				{:else}
					{description}
				{/if}
			</p>

			{#if advanced}
				<div transition:blur|global={{ duration: 250 }}>
					<hr />
					<AdvancedParameters bind:note bind:timeExpiration bind:customPassword />
				</div>
			{/if}
		</fieldset>
	</form>
{/if}

<style>
	.bottom {
		display: flex;
		align-items: flex-end;
		margin-top: 0.5rem;
	}

	.bottom :global(.file) {
		margin-right: 0.5rem;
	}

	.grow {
		flex: 1;
	}

	.paste-indicator {
		position: relative;
		min-height: 200px;
	}

	/* Live preview: input on top, the chosen sheet rendering the text below */
	.live-preview {
		margin-top: 1rem;
	}

	.preview-label {
		display: block;
		font-family: 'Fira Mono', monospace;
		font-size: 0.75rem;
		letter-spacing: 0.2em;
		color: var(--ui-text-1);
		margin-bottom: 0.4rem;
	}

	.page-count {
		margin-left: 0.5rem;
		opacity: 0.7;
	}
	.page-count.over {
		color: var(--ui-clr-error);
		opacity: 1;
	}

	.page-warn {
		margin-top: 0.4rem;
		font-family: var(--ui-font-hand);
		font-size: 1.1rem;
		text-align: center;
	}

	/* "more paper below" cue so the sheet doesn't look cut off */
	.more-hint {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.1rem;
		margin-top: -0.4rem;
		color: var(--ui-text-1);
		opacity: 0.7;
	}
	.more-hint span {
		font-size: 1.2rem;
		line-height: 1;
		animation: bob 2s ease-in-out infinite;
	}
	.more-hint small {
		font-family: 'Fira Mono', monospace;
		font-size: 0.65rem;
		letter-spacing: 0.15em;
	}
	@keyframes bob {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(3px);
		}
	}

	/* pick-paper step: small mode switch row below the picker */
	.mode-row {
		display: flex;
		justify-content: center;
		margin-top: 1.5rem;
	}

	/* write step: header showing chosen paper + repick button */
	.write-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 0.5rem;
	}

	.chosen {
		font-family: var(--ui-font-hand);
		font-size: 1.2rem;
		color: var(--ui-text-1);
	}

	.re-pick {
		font-family: var(--ui-font-hand);
		font-size: 1.05rem;
		color: var(--ui-clr-primary);
		background: transparent;
		border: 1px solid var(--ui-bg-2);
		border-radius: var(--ui-border-radius);
		padding: 0.15rem 0.8rem;
		cursor: pointer;
		transition: var(--ui-anim);
	}
	.re-pick:hover {
		border-color: var(--ui-clr-primary);
	}

	.pasting-overlay {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		background: rgba(0, 0, 0, 0.5);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		color: white;
		z-index: 10;
	}

	.pasting-spinner {
		width: 24px;
		height: 24px;
		border: 2px solid rgba(255, 255, 255, 0.3);
		border-top: 2px solid white;
		border-radius: 50%;
		animation: spin 1s linear infinite;
		margin-bottom: 0.5rem;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
