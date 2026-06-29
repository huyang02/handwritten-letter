<script lang="ts">
	import ThemeToggle from '$lib/ui/ThemeToggle.svelte'
	import { status } from '$lib/stores/status'

	let showHelp = $state(false)
</script>

<footer>
	<ThemeToggle />
	<nav>
		{#if $status?.theme_home_link !== false}
			<a href="/" onclick={() => (window.location.href = '/')}>选纸</a>
		{/if}
		<a href="/about">关于</a>
		{#if $status?.imprint_url}
			<a href={$status.imprint_url} target="_blank" rel="noopener noreferrer">声明</a>
		{:else if $status?.imprint_html}
			<a href="/imprint">声明</a>
		{/if}
		<button type="button" class="help-btn" onclick={() => (showHelp = true)} aria-label="使用说明">
			?
		</button>
	</nav>
</footer>

{#if showHelp}
	<div
		class="overlay"
		role="button"
		tabindex="0"
		onclick={() => (showHelp = false)}
		onkeydown={(e) => e.key === 'Escape' && (showHelp = false)}
	>
		<div class="modal" onclick={(e) => e.stopPropagation()} role="dialog" aria-label="使用说明">
			<button type="button" class="close" onclick={() => (showHelp = false)}>✕</button>
			<h2>使用说明</h2>

			<div class="section">
				<h3>❖ 如何寄信</h3>
				<ol>
					<li>选择一款喜欢的信纸（滚轮 / 左右键 / 触屏滑动切换）</li>
					<li>点击信纸进入书写界面</li>
					<li>写下你想说的话（支持中英文，自动手写体呈现）</li>
					<li>点击「创建」生成分享链接，把链接发给对方</li>
					<li>对方打开链接即可阅读这封手写信</li>
				</ol>
			</div>

			<div class="section">
				<h3>❖ 限制</h3>
				<ul>
					<li>每封信最多 <b>3 页</b>，超出请精简</li>
					<li>信件保存在服务器内存中，服务重启会清除</li>
					<li>阅后即焚：达到查看次数或超时后自动销毁</li>
				</ul>
			</div>

			<div class="section">
				<h3>❖ 小提示</h3>
				<ul>
					<li>分享链接里的 <code>#</code> 后面是解密密钥，<b>请完整复制</b>，否则对方无法打开</li>
					<li>默认查看次数为 1 次，可在「高级设置」里调整</li>
					<li>对方打开后请尽快复制内容，关闭后无法再次查看</li>
					<li>不同信纸有不同排版（横排 / 竖排），文字会自动适配</li>
				</ul>
			</div>
		</div>
	</div>
{/if}

<style>
	footer {
		display: flex;
		justify-content: space-between;
		padding: 1rem;
		position: fixed;
		bottom: 0;
		right: 0;
		width: 100%;
		background-color: var(--ui-bg-0-85);
		backdrop-filter: blur(2px);
	}

	a {
		margin: 0 0.5rem;
		font-family: var(--ui-font-hand);
		font-size: 1.1rem;
	}

	nav {
		display: flex;
		flex-direction: row;
		justify-content: flex-end;
		align-items: center;
	}

	.help-btn {
		margin: 0 0.5rem;
		width: 1.6rem;
		height: 1.6rem;
		border: 1px solid var(--ui-bg-2);
		border-radius: 50%;
		background: var(--ui-bg-1);
		color: var(--ui-text-0);
		font-family: var(--ui-font-hand);
		font-size: 1.1rem;
		line-height: 1;
		cursor: pointer;
		transition: var(--ui-anim);
	}
	.help-btn:hover {
		border-color: var(--ui-clr-primary);
		color: var(--ui-clr-primary);
	}

	/* modal */
	.overlay {
		position: fixed;
		inset: 0;
		background: rgba(0, 0, 0, 0.5);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 200;
		padding: 1rem;
	}

	.modal {
		position: relative;
		max-width: 32rem;
		width: 100%;
		max-height: 80vh;
		overflow-y: auto;
		background: var(--ui-bg-0);
		border: 2px solid var(--ui-bg-2);
		border-radius: var(--ui-border-radius);
		padding: 1.5rem 1.8rem;
		box-shadow: 0 8px 32px rgba(58, 46, 31, 0.4);
	}

	.close {
		position: absolute;
		top: 0.6rem;
		right: 0.8rem;
		border: none;
		background: transparent;
		color: var(--ui-text-1);
		font-size: 1.2rem;
		cursor: pointer;
	}

	h2 {
		font-family: var(--ui-font-hand);
		font-size: 2rem;
		font-weight: normal;
		color: var(--ui-text-0);
		margin: 0 0 1rem;
	}

	.section {
		margin-bottom: 1.2rem;
	}

	h3 {
		font-family: var(--ui-font-hand);
		font-size: 1.35rem;
		font-weight: normal;
		color: var(--ui-clr-primary);
		margin: 0 0 0.4rem;
	}

	ol,
	ul {
		margin: 0;
		padding-left: 1.4rem;
		font-family: var(--ui-font-hand);
		font-size: 1.15rem;
		line-height: 1.8;
		color: var(--ui-text-1);
	}
	ul {
		list-style: '· ';
	}

	b {
		color: var(--ui-text-0);
	}

	/* code in help is descriptive -> handwriting, not monospace */
	.modal :global(code) {
		font-family: var(--ui-font-hand);
		font-size: 1.05em;
		color: var(--ui-clr-primary);
	}
</style>
