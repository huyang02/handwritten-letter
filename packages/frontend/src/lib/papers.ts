/**
 * Stationery paper definitions — single source of truth, data-driven.
 *
 * Each paper stores the EXACT regions the user drew on the /tune page:
 *   - write : rectangles (in % of paper width/height) where text may appear
 *   - avoid : rectangles where text must NOT appear (ornaments, paintings)
 *   - lines : horizontal ruling positions (% of height) → derive line pitch
 *             (empty for plain papers → use comfortable default)
 *   - direction : horizontal (ltr) or vertical (rtl 古书式)
 *
 * All coordinates are % so the layout is identical at any display size.
 * The renderer (PaperSheet) places text strictly within `write`, never in
 * `avoid`, using `lines` (or a default) for line spacing.
 */
export type PaperId = 'cream' | 'purple-star' | 'brown-bird' | 'brown-branch'
export type PaperDirection = 'horizontal' | 'vertical'

export type Rect = { x: number; y: number; w: number; h: number }

export type Paper = {
	id: PaperId
	name: string
	/** optional display-only english subtitle (defaults to id when unset) */
	nameEn?: string
	img: string
	textColor: string
	direction: PaperDirection
	theme: string
	/** writing regions (text flows through them in order) */
	write: Rect[]
	/** regions text must avoid (ornaments/paintings) */
	avoid: Rect[]
	/** ruling line y-positions (% of height); empty = use default pitch */
	lines: number[]
	/**
	 * Font-size scale relative to linePitch. Default 0.62 keeps the original
	 * size. INCREASE to make glyphs bigger WITHOUT touching positions:
	 * linePitch (hence every x/y coordinate and chars-per-page) is unaffected,
	 * only how large each glyph is drawn within its cell. Stay < ~0.85 to avoid
	 * spilling into the next row.
	 */
	fontScale: number
}

export const DEFAULT_PAPER: PaperId = 'cream'

export const PAPERS: Paper[] = [
	{
		id: 'cream',
		name: '素笺',
		img: '/papers/paper-1-cream.webp',
		textColor: '#3a2e1f',
		direction: 'horizontal',
		theme: '净纸无饰，留白如初。',
		write: [{ x: 10.6, y: 7.8, w: 79.2, h: 85 }],
		avoid: [],
		lines: [],
		fontScale: 0.7,
	},
	{
		id: 'purple-star',
		name: '星笺',
		img: '/papers/paper-2-purple-star.jpg',
		textColor: '#3a2e1f',
		direction: 'horizontal',
		theme: '淡紫框缘，星叶缀角，清雅含蓄。',
		write: [{ x: 13.8, y: 10.9, w: 73.4, h: 80.2 }],
		avoid: [],
		lines: [15.8, 21.5, 26.9, 32.4, 38.2, 43.7, 49, 54.8, 60.4, 65.8, 71.4, 77.2, 82.6, 88],
		fontScale: 0.72,
	},
	{
		id: 'brown-bird',
		name: '萌犬笺',
		nameEn: 'puppy',
		img: '/papers/paper-3-brown-bird.png',
		textColor: '#3a2e1f',
		direction: 'horizontal',
		theme: '浅棕勾边，可爱小狗栖于纸上。',
		write: [{ x: 19.8, y: 24, w: 57.7, h: 56.9 }],
		avoid: [
			{ x: 26.7, y: 64.5, w: 11.6, h: 1.6 },
			{ x: 21.3, y: 64.3, w: 17.9, h: 19.4 },
			{ x: 18.1, y: 64.7, w: 20.7, h: 18.4 },
		],
		lines: [],
		fontScale: 0.82,
	},
	{
		id: 'brown-branch',
		name: '枝桠笺',
		img: '/papers/paper-4-brown-branch.webp',
		textColor: '#3a2e1f',
		direction: 'vertical',
		theme: '枝桠斜出，墨痕疏淡，竖排古意。',
		write: [{ x: 14.7, y: 12.4, w: 70.5, h: 75.3 }],
		avoid: [{ x: 58.9, y: 64.3, w: 27.6, h: 24.2 }],
		lines: [],
		fontScale: 0.62,
	},
]

/** Plain background used by the whole site behind content. */
export const SITE_BG = '/papers/background.jpg'

/** Plum-blossom texture used as the writing input box backdrop. */
export const INPUT_BG = '/papers/plum-blossom.webp'

/** Resolve a stored id back to a Paper, falling back to the default. */
export function getPaper(id: string | undefined | null): Paper {
	return PAPERS.find((p) => p.id === id) ?? PAPERS.find((p) => p.id === DEFAULT_PAPER)!
}

// paper image aspect ratios (h/w) — kept in sync with PaperSheet
const ASPECT: Record<string, number> = {
	cream: 1620 / 1080,
	'purple-star': 1024 / 725,
	'brown-bird': 1542 / 1024,
	'brown-branch': 800 / 566,
}

/**
 * Estimate how many characters fit on one sheet of the given paper.
 * Mirrors PaperSheet's layout so the page-count limit (1-3 pages) is accurate.
 * Used by the composer to warn before exceeding MAX_PAGES.
 */
export function charsPerPage(paper: Paper): number {
	const region = paper.write[0]
	const vertical = paper.direction === 'vertical'
	const ls = paper.lines
	const linePitch =
		ls.length >= 2
			? [...ls].sort((a, b) => a - b).reduce((s, y, i, arr) => (i ? s + y - arr[i - 1] : 0), 0) /
				(ls.length - 1)
			: vertical
				? 8.5
				: 5.5
	const fontSize = linePitch * 0.62
	const aspect = ASPECT[paper.id] ?? 1.5
	const charW = fontSize // width%
	const charH = fontSize / aspect // height%
	let capacity: number
	if (vertical) {
		const cols = Math.floor(region.w / linePitch)
		const rowsPerCol = Math.floor(region.h / charH)
		capacity = cols * rowsPerCol
	} else {
		const rows = Math.floor(region.h / linePitch)
		const charsPerRow = Math.floor(region.w / charW)
		capacity = rows * charsPerRow
	}
	// subtract chars that would fall in avoid regions (conservative: count grid
	// cells overlapping each avoid rect), so the page estimate matches the
	// real per-character layout that skips avoid areas.
	for (const a of paper.avoid) {
		// overlap of avoid rect with the writing region
		const ox = Math.max(0, Math.min(a.x + a.w, region.x + region.w) - Math.max(a.x, region.x))
		const oy = Math.max(0, Math.min(a.y + a.h, region.y + region.h) - Math.max(a.y, region.y))
		if (ox <= 0 || oy <= 0) continue
		if (vertical) {
			const avoidCols = Math.ceil(ox / linePitch)
			const avoidRows = Math.ceil(oy / charH)
			capacity -= avoidCols * avoidRows
		} else {
			const avoidRows = Math.ceil(oy / linePitch)
			const avoidCols = Math.ceil(ox / charW)
			capacity -= avoidRows * avoidCols
		}
	}
	return Math.max(1, capacity)
}

/** Max sheets a letter may span. */
export const MAX_PAGES = 3

/**
 * Short, evocative letter-writing vignettes. One is picked at random to fade
 * in beside the sheet on the pick-a-paper page.
 */
export const LETTER_STORIES: string[] = [
	'见字如晤。窗外又落了一夜的雨，不知远方近来可好？',
	'展信佳。提笔半晌，竟不知从何说起，唯念故人安。',
	'纸短情长，所言不及万一。愿君加餐食，岁岁常相见。',
	'一别数载，梦中常见旧时庭院。今寄数字，聊表寸心。',
	'山高水长，各自珍重。他日重逢，再把酒言欢。',
	'寒夜灯下，研墨展笺。千言万语，皆付此一纸。',
	'春去秋来，又是一年。遥祝安康，勿念。',
	'此心耿耿，欲言又止。且将心事，尽付鸿雁。',
]
