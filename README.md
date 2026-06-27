# 手书密信 · Handwritten Letter

基于 [cryptgeon](https://github.com/cupcakearmy/cryptgeon)（安全阅后即焚便签分享服务）的**古风水墨书信化改编**：把原来的"青色科技 + 等宽字体"界面，改造成**接收方像在阅读一封手写信**的体验。

> 📮 仓库：<https://gitee.com/young-h/handwritten-letter>

---

## 改编概览

| 项目 | 改编内容 |
|------|---------|
| **字体** | 钟齐志莽行书（中文毛笔行书，自托管 woff2）+ Caveat（英文随性连笔）+ Fira Mono（UI/链接/密码保留等宽） |
| **配色** | 古风水墨：米黄做旧纸底 + 深褐墨字 + 朱砂红主色；亮/暗两档，默认跟随系统 |
| **信纸选择** | 全屏横向幻灯片（鼠标滚轮 / 键盘左右 / 触屏滑动切换），4 款信纸可选 |
| **信纸渲染** | JS 逐字布局：每个字单独计算坐标，精确绕开装饰区（花鸟/画作），横/竖排，文字落横线，长信自动分页换新纸 |
| **信纸数据驱动** | `papers.ts` 存储用户画的书写区/避让区/行线坐标，渲染严格按坐标 |
| **数据传递** | 信纸选择存进 `note.meta.paper`，随密信传到接收方，后端零改动 |
| **全站背景** | `background.jpg` 水墨宣纸质感 + 半透明纸色遮罩 |

---

## 当前状态

### ✅ 已完成
- 字体基建（自托管 woff2 + unicode-range 分段 + font-display:swap）
- 全站配色与排版 token（保留 `--ui-*` token 名 + 亮/暗主题切换，组件自动级联）
- 信纸选择页（全屏横向幻灯片）
- 信纸渲染器（JS 逐字布局，精确绕开 avoid 区）
- 4 款信纸参数已调好并固化（②贴线、③避花鸟、④竖排避画、列宽/间距已校准）
- 信纸选择数据传递（meta.paper）
- 实时预览（写信时下方实时渲染所选信纸）
- mock 后端已用于本地开发调试（开发辅助，未入仓库）

### 🔲 待完成（下次继续）
- **其余组件古风化**（阶段 3f）：Button / NoteResult（创建成功页分享链接+二维码）/ AboutParagraph（`▶`换古风符号）/ toast（圆角）等细节
- **PastedFilesPreview** 硬编码浅灰调色板换 token
- **宝塔 Docker 部署方案**（redis + 后端 + 前端一键起）
- 完整前后端联调验证（需真实后端）

---

## 4 款信纸参数（已固化，记录备查）

坐标均为相对信纸图百分比，源自 `/tune` 调参页用户手画：

| 信纸 | 方向 | 书写区 (x,y,w,h) | 避让区 | 行线 |
|------|------|------------------|--------|------|
| ①素笺 | 横排 | 10.6, 7.8, 79.2×85 | 无 | 无（默认行距 5.5%）|
| ②星笺 | 横排 | 13.8, 11.9, 73.4×80.2 | 无 | 14 条（间距≈5.5%）|
| ③花鸟笺 | 横排 | 19.8, 24, 57.7×56.9 | 3 个（左下花鸟）| 无 |
| ④枝桠笺 | 竖排 | 14.7, 12.4, 70.5×75.3 | 1 个（右下画）| 无（列宽 8.5%）|

**渲染微调参数**（在 `PaperSheet.svelte`）：
- ②横排：字贴行底（`y + linePitch - charH`），不超出 region
- ④竖排：列宽默认 8.5%，整体右移 0.1 个列宽

---

## 本地开发

### 环境要求
- Node 22+ / pnpm 11+
- 前端依赖 `cryptgeon/shared`（来自 `packages/cli`，需先 `pnpm install` + `pnpm --filter cryptgeon build`）

### 起前端 dev
```bash
pnpm install
pnpm --filter @cryptgeon/web dev   # http://localhost:3000
```

### 后端（完整联调）
cryptgeon 官方用 Docker 部署（redis + rust 后端）。本机开发可用 `docker-compose.dev.yaml` 起 redis + 后端，前端 dev server 自动代理 `/api` 到 `:8000`。

> 说明：开发期间曾用一个临时 mock 后端（`mock-backend.mjs`，内存模拟 API）调样式，**未入仓库**。需要可重新写。

### 信纸参数调整（隐藏调参页）
调参页 `/tune` **已删除**（开发辅助）。如需重新调信纸坐标：
1. 重建 `src/routes/tune/+page.svelte`（git 历史可找回）
2. 画框定书写区/避让区/行线 → 导出坐标 → 写进 `papers.ts`

---

## 改造的技术要点（备查）

### 字体加载（自托管）
- 钟齐志莽行书 92 个 woff2 子集（按 unicode-range 分段），放 `packages/frontend/static/fonts/`
- `static/fonts.css` 定义 92 个 `@font-face`，`app.html` 引入
- Caveat（英文）走 `@fontsource/caveat` npm 包打包
- 字体栈变量 `--ui-font-hand`，正文用之；`code/input/.qr` 保留 Fira Mono

### 信纸渲染（JS 逐字布局）
`PaperSheet.svelte` 核心算法：
1. 横排：书写区左上起，逐字左→右，到右边界换行，到下边界换页
2. 竖排：书写区右上起，逐字上→下，到下边界换列（右→左）
3. 每个字判断是否落在 `avoid` 矩形 → 落入则跳过该位置（精确绕开装饰）
4. 行距来自 `lines`（②）或默认；字贴行底；超区换新纸

### 数据传递
`note.meta.paper`（明文，与 `type`/`derivation` 同级）。后端 `meta` 是纯字符串透传（`model.rs: pub meta: String`），**后端零改动**。前端 `NoteMeta` 加可选 `paper?: string`。

---

## 原项目信息

Fork 自 [cryptgeon](https://github.com/cupcakearmy/cryptgeon) by cupcakearmy。
原项目是安全、开源的阅后即焚便签/文件分享服务（客户端 AES-GCM 加密，密钥在 URL `#` 片段，服务端不可见）。

技术栈：SvelteKit 2 + Svelte 5（前端）/ Rust（后端）/ Node CLI。
