/**
 * 钟齐志莽行书 (Zhi Mang Xing) — 两阶段字体加载的子集生成脚本。
 *
 * 用 pyftsubset 从原始 TTF 切出仅含「首屏文案」字形的超小 woff2（~67KB），
 * 作为第一阶段渲染阻塞加载；第二阶段仍用 Google 原装的 92 个 unicode-range
 * 子集（fonts.css）做后台预取兜底，覆盖日常输入与生僻字。
 *
 * 产物（写入 static/，幂等可重跑）:
 *   static/fonts/critical.woff2     仅首屏字形的单文件 woff2（第一阶段·阻塞）
 *   static/fonts-critical.css       指向 critical.woff2 的 @font-face（font-display:swap）
 *   static/fonts-manifest.json      { commonUrls } 第二阶段需预取的子集（中高频桶）
 *
 * 第二阶段（critical+common 声明 + common 预取）由 src/lib/fonts.ts 在 load 后触发。
 * 原始 fonts.css（92 子集）保留不动，作为生僻字按 unicode-range 按需取的兜底。
 *
 * 依赖: Python 3 + fontTools (pip install fonttools)；原始 TTF 在 static/fonts/src/。
 * 用法: pnpm fonts:subset
 *
 * --------------------------------------------------------------------------- *
 * 维护须知: 「首屏文案」日后增删汉字时，同步修改下方 CRITICAL_TEXT_SOURCES，
 *           再跑一次本脚本。每段都标注了源文件行号，便于核对。
 * --------------------------------------------------------------------------- */
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join, basename } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FRONTEND = join(__dirname, '..')
const STATIC = join(FRONTEND, 'static')
const FONTS_DIR = join(STATIC, 'fonts')
const SRC_DIR = join(FONTS_DIR, 'src')
const SRC_TTF = join(SRC_DIR, 'ZhiMangXing-Regular.ttf')
const SRC_CSS = join(STATIC, 'fonts.css') // Google 原装 92 子集，兜底用

// ─────────────────────────────────────────────────────────────────────────────
// 1. 首屏文案 —— 直接从源码内联（汉字 + 全角标点 + 常用 ASCII 标点）。
//    只收集首屏渲染得到的字；textarea 动态输入的内容不算首屏。
// ─────────────────────────────────────────────────────────────────────────────

// src/lib/papers.ts —— 信纸名(50,63,75,91) + 主题(54,67,79,95) + 全部 14 条 LETTER_STORIES(121-136)
//   LETTER_STORIES 首屏随机抽 4~5 条，必须全部覆盖才算「首屏零闪烁」。
const PAPER_NAMES = ['素笺', '星笺', '萌犬笺', '枝桠笺']
const PAPER_THEMES = [
	'净纸无饰，留白如初。',
	'淡紫框缘，星叶缀角，清雅含蓄。',
	'浅棕勾边，可爱小狗栖于纸上。',
	'枝桠斜出，墨痕疏淡，竖排古意。',
]
const LETTER_STORIES = [
	'见字如晤。窗外又落了一夜的雨，不知远方近来可好？',
	'展信佳。提笔半晌，竟不知从何说起，唯念故人安。',
	'纸短情长，所言不及万一。愿君加餐食，岁岁常相见。',
	'一别数载，梦中常见旧时庭院。今寄数字，聊表寸心。',
	'山高水长，各自珍重。他日重逢，再把酒言欢。',
	'寒夜灯下，研墨展笺。千言万语，皆付此一纸。',
	'春去秋来，又是一年。遥祝安康，勿念。',
	'此心耿耿，欲言又止。且将心事，尽付鸿雁。',
	'尺素频传，未敢稍怠。惟愿远方，岁岁清安。',
	'风过檐角，忽忆旧时月色。遥问故人，别来无恙？',
	'灯花落尽，墨痕未干。所思千万缕，尽在这三两行。',
	'江南又绿，北地犹寒。望君添衣，莫负春光。',
	'世事如潮，此心不移。纵隔山河，亦如对坐。',
	'执笔迟迟，落墨匆匆。惟愿读信之人，眉眼含笑。',
]

// src/lib/views/Footer.svelte —— 导航: 选纸(12) / 关于(14) / 声明(16,18)
const FOOTER_NAV = ['选纸', '关于', '声明']

// locales/zh.json home.intro(23) —— 顶部介绍语（zh locale 下首屏可见）
const HOME_INTRO_ZH = '一瞬笺，寄出一封加密的手写信，阅后即焚。'

// src/routes/+layout.svelte —— 兜底页面标题(23)
const FALLBACK_TITLE = '一瞬笺'

const CRITICAL_TEXT = [
	...PAPER_NAMES,
	...PAPER_THEMES,
	...LETTER_STORIES,
	...FOOTER_NAV,
	HOME_INTRO_ZH,
	FALLBACK_TITLE,
	// 保险：数字与常见 ASCII / 全角标点（即使源码没显式列出也纳入，成本可忽略）
	'0123456789',
	'.,!?:;()[]',
	'、，。！？：；',
	' ' // 空格
].join('')

// 去重 codepoint 集合
const CRITICAL_CODEPOINTS = [...new Set([...CRITICAL_TEXT].map((c) => c.codePointAt(0)))]

// ─────────────────────────────────────────────────────────────────────────────
// 2. 前置检查：原始 TTF + fontTools 必须就位
// ─────────────────────────────────────────────────────────────────────────────
if (!existsSync(SRC_TTF)) {
	console.error(`[fonts] 找不到原始 TTF: ${SRC_TTF}`)
	console.error('[fonts] 请把 ZhiMangXing-Regular.ttf 放到 static/fonts/src/ 后重跑。')
	console.error('    下载: https://raw.githubusercontent.com/google/fonts/main/ofl/zhimangxing/ZhiMangXing-Regular.ttf')
	process.exit(1)
}

// 探测 pyftsubset 调用方式：优先独立命令，回退 python -m fontTools.subset。
// 注意 pyftsubset 无 --version/--help 零退出码，故用「无字体参数调用看是否打印 usage」判定。
function detectSubsetCmd() {
	const candidates = [
		{ cmd: 'pyftsubset', prefix: [] },
		{ cmd: 'python', prefix: ['-m', 'fontTools.subset'] },
		{ cmd: 'python3', prefix: ['-m', 'fontTools.subset'] }
	]
	for (const c of candidates) {
		try {
			// 不带字体文件调用，pyftsubset 会打印 usage 并以码 2 退出；
			// 若命令根本不存在则抛 ENOENT —— 只排除后者。
			execFileSync(c.cmd, [...c.prefix], { stdio: 'ignore' })
			return c // 实际不会走到（pyftsubset 必非零退出），保留以防万一
		} catch (e) {
			// ENOENT = 命令不存在，继续试下一个；其它错误（含非零退出）= 命令存在
			if (e.code === 'ENOENT') continue
			return c
		}
	}
	return null
}
const subsetCmd = detectSubsetCmd()
if (!subsetCmd) {
	console.error('[fonts] 未找到 pyftsubset 或 fontTools。请安装: pip install fonttools brotli')
	process.exit(1)
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. pyftsubset 切首屏超小子集 → static/fonts/critical.woff2
// ─────────────────────────────────────────────────────────────────────────────
const CRITICAL_WOFF2 = join(FONTS_DIR, 'critical.woff2')
const UNICODES_FILE = join(SRC_DIR, 'critical-unicodes.txt') // pyftsubset --unicodes-file

writeFileSync(
	UNICODES_FILE,
	CRITICAL_CODEPOINTS.map((cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`).join(',')
)

const subsetArgs = [
	...subsetCmd.prefix,
	SRC_TTF,
	`--unicodes-file=${UNICODES_FILE}`,
	'--flavor=woff2',
	`--output-file=${CRITICAL_WOFF2}`,
	'--layout-features=*',
	'--no-hinting',
	'--desubroutinize',
	'--drop-tables=DSIG',
	'--recommended-glyphs'
]
console.log('[fonts] 调用 pyftsubset 切首屏子集...')
execFileSync(subsetCmd.cmd, subsetArgs, { stdio: 'inherit' })

const criticalBytes = existsSync(CRITICAL_WOFF2) ? statSync(CRITICAL_WOFF2).size : 0
if (criticalBytes === 0) {
	console.error('[fonts] critical.woff2 生成失败，中止。')
	process.exit(1)
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. 写 fonts-critical.css —— 指向 critical.woff2 的单条 @font-face
//    font-display: swap：即使 67KB 渲染阻塞，浏览器也会先用 fallback 显示，
//    字体到了无缝切；67KB 极小，实际几乎瞬间到位。
// ─────────────────────────────────────────────────────────────────────────────
const criticalCss = `/* 钟齐志莽行书 / Zhi Mang Xing — 首屏 critical 子集 (AUTO-GENERATED).
   仅含首屏文案字形，由 pyftsubset 从原始 TTF 切出。渲染阻塞加载，首屏零闪烁。
   请勿手改；改首屏文案请编辑 scripts/fonts-subsets.mjs 后重跑 \`pnpm fonts:subset\`。
   Source: Google Fonts (SIL OFL 1.1). font-display: swap. */

@font-face {
  font-family: 'Zhi Mang Xing';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url(/fonts/critical.woff2) format('woff2');
}
`
writeFileSync(join(STATIC, 'fonts-critical.css'), criticalCss)

// ─────────────────────────────────────────────────────────────────────────────
// 5. 解析 fonts.css 的 92 子集，挑出「中高频」桶作为第二阶段预取清单。
//    规则：编号 .100–.119（Google 把高频 CJK 集中在这一段）。
// ─────────────────────────────────────────────────────────────────────────────
function subsetIndex(url) {
	const m = url.match(/\.(\d+)\.woff2$/)
	return m ? parseInt(m[1], 10) : -1
}

const css = readFileSync(SRC_CSS, 'utf8')
const FONT_FACE_RE = /@font-face\s*\{([^}]*)\}/g
const SRC_RE = /src:\s*url\(([^)]+)\)/
const commonUrls = []
let mm
while ((mm = FONT_FACE_RE.exec(css)) !== null) {
	const srcM = SRC_RE.exec(mm[1])
	if (!srcM) continue
	const url = srcM[1].trim()
	const i = subsetIndex(url)
	// .100–.119: 常用 CJK 桶，日常输入主力 → 后台预取
	if (i >= 100 && i <= 119) commonUrls.push(url)
}

writeFileSync(
	join(STATIC, 'fonts-manifest.json'),
	JSON.stringify({ commonUrls }, null, 2) + '\n'
)

// ─────────────────────────────────────────────────────────────────────────────
// 6. 报告
// ─────────────────────────────────────────────────────────────────────────────
const fmtKB = (n) => (n / 1024).toFixed(0) + 'KB'
console.log('')
console.log('[fonts] 首屏去重字符数:', CRITICAL_CODEPOINTS.length)
console.log('[fonts] critical.woff2 :', fmtKB(criticalBytes), '→ fonts-critical.css (第一阶段·阻塞)')
console.log('[fonts] common 子集数 :', commonUrls.length, '个 (.100-.119 高频CJK桶) → fonts-manifest.json (第二阶段·后台预取)')
console.log('[fonts] 兜底           : fonts.css 92 子集保留，生僻字按 unicode-range 按需')
