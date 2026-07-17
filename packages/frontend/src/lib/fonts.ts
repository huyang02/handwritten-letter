/**
 * 钟齐志莽行书 — 两阶段字体加载器（客户端）。
 *
 * 配合 src/app.html 里渲染阻塞加载的 fonts-critical.css（第一阶段·首屏超小子集，
 * 仅 65KB，覆盖首屏全部字），这里负责第二阶段：页面 load 之后导入「整体字体」——
 *   1. 注入 fonts.css（92 个 unicode-range 子集声明），让浏览器对当前 DOM 里
 *      critical 之外的字按需取；后续用户输入任意字都能找到对应子集。
 *   2. 在浏览器空闲时把中高频 CJK 子集（.100–.119）的 woff2 字节预热进缓存，
 *      覆盖 99% 日常输入，做到打字时零等待。
 *
 * 设计要点：
 *   - 只在浏览器跑（SSR 安全）。
 *   - 不阻塞任何交互：用 requestIdleCallback（降级 setTimeout）排程。
 *   - 失败静默：字体是渐进增强，绝不能影响主功能。
 *   - 不重复加载 critical 的 woff2：preload 对已缓存资源是 no-op。
 *
 * 触发：在 src/routes/+layout.svelte 的 onMount 里调用 initFontStaging() 一次。
 */

const FONT_FAMILY = 'Zhi Mang Xing'
const FULL_CSS = '/fonts.css'
const MANIFEST_URL = '/fonts-manifest.json'

/** 在 <head> 注入一个 stylesheet link（若未存在）。返回是否真正插入。 */
function injectStylesheet(href: string): boolean {
	if (document.querySelector(`link[rel="stylesheet"][href="${href}"]`)) return false
	const link = document.createElement('link')
	link.rel = 'stylesheet'
	link.href = href
	document.head.appendChild(link)
	return true
}

/**
 * 用 <link rel="preload" as="font"> 把单个 woff2 预热进 HTTP 缓存。
 * 选 preload 而非 FontFace API：兼容性更好，且 woff2 落进缓存后，
 * fonts-full.css 里的 @font-face 在真正渲染到对应字符时能零延迟命中。
 */
function preloadFont(href: string): void {
	const link = document.createElement('link')
	link.rel = 'preload'
	link.as = 'font'
	link.type = 'font/woff2'
	link.href = href
	link.crossOrigin = 'anonymous'
	document.head.appendChild(link)
}

/** requestIdleCallback 降级到 setTimeout，保证老浏览器可用。 */
function whenIdle(cb: () => void): void {
	const ric = (window as any).requestIdleCallback as ((cb: () => void) => number) | undefined
	if (typeof ric === 'function') ric(cb)
	else setTimeout(cb, 1)
}

interface FontManifest {
	commonUrls: string[]
}

/** 第二阶段主体逻辑。在 window load 事件后调用。 */
function stage2(): void {
	// 2a: 导入「整体字体」——挂上 fonts.css（92 子集声明）。
	// 声明本身不下载字体，浏览器只会对当前 DOM 用到的、且 critical.woff2 未覆盖的
	// 字按 unicode-range 发起请求；用户后续输入任意字也都能找到对应子集。
	injectStylesheet(FULL_CSS)

	// 2b: 空闲时预热中高频 CJK 子集（.100–.119）字节进缓存，覆盖 99% 日常输入。
	// critical.woff2 已覆盖首屏，这里只预热 common，避免重复。
	whenIdle(() => {
		fetch(MANIFEST_URL)
			.then((r) => (r.ok ? (r.json() as Promise<FontManifest>) : null))
			.then((manifest) => {
				if (!manifest?.commonUrls) return
				for (const url of manifest.commonUrls) preloadFont(url)
			})
			.catch(() => {
				/* 字体预取失败不影响功能 */
			})
	})
}

/**
 * 启动两阶段加载。幂等：多次调用只挂一次 load 监听。
 * 在 +layout.svelte onMount 调用。
 */
export function initFontStaging(): void {
	if (typeof window === 'undefined') return
	if ((window as any).__fontStagingStarted) return
	;(window as any).__fontStagingStarted = true

	if (document.readyState === 'complete') {
		stage2()
	} else {
		window.addEventListener('load', stage2, { once: true })
	}
}

/** 仅供调试/测试暴露：该字族是否已就绪。 */
export function isFontReady(): Promise<boolean> {
	if (typeof document === 'undefined' || !document.fonts) return Promise.resolve(false)
	return document.fonts.load(`16px "${FONT_FAMILY}"`).then(
		() => document.fonts.check(`16px "${FONT_FAMILY}"`)
	)
}
