<script lang="ts">
	import AboutParagraph from '$lib/ui/AboutParagraph.svelte'
</script>

<svelte:head>
	<title>关于 · 一瞬笺</title>
</svelte:head>

<section class="content">
	<h1>关于 一瞬笺</h1>

	<p>
		<i>一瞬笺</i> 是一个阅后即焚的加密书信分享服务——把你想说的话写在古风信纸上，像寄出一封手写信。
		参考自开源项目 <a href="https://github.com/cupcakearmy/cryptgeon" target="_blank" rel="noopener noreferrer"><i>Cryptgeon</i></a>。
	</p>

	<AboutParagraph title="它是如何工作的">
		<span>
			每封信都有一把随机生成的 <code>密钥（256位）</code>。信件内容在<strong>你的浏览器里加密</strong>后才发送到服务器，
			数据只存在内存中，<strong>从不落盘</strong>。服务器永远看不到密钥，也无法解开信件内容。
			收信人打开链接时，密钥留在链接的 <code>#</code> 片段里（不会上传服务器），在本地解密呈现。
		</span>
	</AboutParagraph>

	<AboutParagraph title="特性">
		<ul>
			<li>客户端 AES 加密，服务器无法解读内容</li>
			<li>可设定查看次数 / 有效时间，阅后即焚</li>
			<li>仅在内存中存储，服务重启即清除</li>
			<li>古风手写信纸，横竖排版随心</li>
		</ul>
	</AboutParagraph>

	<AboutParagraph title="致谢">
		<span>
			本项目基于开源项目 <a href="https://github.com/cupcakearmy/cryptgeon" target="_blank" rel="noopener noreferrer">Cryptgeon</a> 改编，
			感谢原作者 cupcakearmy 的开源精神。
		</span>
	</AboutParagraph>
</section>

<style>
	section {
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 2rem;
	}

	h1 {
		font-family: var(--ui-font-hand);
		font-size: 2.6rem;
		font-weight: normal;
		color: var(--ui-text-0);
		margin: 0;
	}

	p {
		font-family: var(--ui-font-hand);
		font-size: 1.25rem;
		line-height: 1.8;
		color: var(--ui-text-1);
	}

	ul {
		margin: 0;
		padding: 0;
		padding-left: 1.2rem;
		list-style: '❖ ';
		font-family: var(--ui-font-hand);
		font-size: 1.2rem;
		line-height: 1.9;
		color: var(--ui-text-1);
	}

	/* code tags in about are descriptive (not real code) -> keep handwriting */
	code {
		font-family: var(--ui-font-hand);
		font-size: 1.05em;
		color: var(--ui-clr-primary);
	}

	/* links in about are inline prose -> handwriting, not monospace */
	a {
		font-family: var(--ui-font-hand);
		font-size: 1.2rem;
		color: var(--ui-clr-primary);
	}
</style>
