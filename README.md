<div align="center">

# 一瞬筏 · Handwritten Letter

**古风水墨书信化的阅后即焚密信**

让接收方像在阅读一封手写信

</div>

<p align="center">
  <img src="design/introduce.png" alt="一瞬筏首页" width="720" />
</p>

<p align="center">
  <em>选一张信纸,手写一段话,生成一封阅后即焚的密信</em>
</p>

<p align="center">
  <img src="design/body.png" alt="密信正文渲染" width="720" />
</p>

<p align="center">
  <em>接收方看到的是宣纸上逐字手书的呈现,读完即焚</em>
</p>

---

## 这是什么

**一瞬筏**是基于 [cryptgeon](https://github.com/cupcakearmy/cryptgeon)(开源阅后即焚便签分享服务)的**古风改编版**。

原版是「青色科技 + 等宽字体」的极客工具风;本作把它改造成**水墨书信**——你选一张信纸,手写一段话,生成一封密信链接发给对方。对方打开后,看到的是**像在宣纸上手写**的呈现,读完即焚。

> 🔒 **安全模型**:客户端 AES-GCM 加密,密钥在 URL `#` 片段中,服务端全程看不到明文。阅后即焚,不可追溯。

---

## 特性

| 特性 | 说明 |
|------|------|
| 🖌 **古风水墨 UI** | 钟齐志莽行书(中文毛笔)+ Caveat(英文连笔)+ 米黄做旧纸底 + 朱砂红主色 |
| 📜 **4 款信纸** | 素笺 / 星笺 / 萌犬笺 / 枝桠笺,各有独立字号、书写区、避让区 |
| ✍ **逐字布局渲染** | JS 逐字计算坐标,精确绕开装饰区,横/竖排,长信自动分页 |
| 👀 **阅后即焚** | 支持按次数/时间过期,看完即销毁 |
| 📎 **文件 + 文字** | 支持纯文字密信,也支持文件附件 |
| 📱 **移动端适配** | 响应式布局,手机/电脑皆可阅读 |
| 🌗 **亮/暗双主题** | 默认跟随系统 |
| 🔒 **端到端加密** | 服务端零知识,只存密文 |

---

## 项目结构

```
cryptgeon/
├── packages/
│   ├── frontend/          # 前端 (SvelteKit 2 + Svelte 5)
│   │   ├── src/lib/
│   │   │   ├── papers.ts          # 📜 信纸数据 (字号/位置/避让区)
│   │   │   ├── ui/PaperSheet.svelte  # ✍ 逐字布局渲染器
│   │   │   └── ui/PaperPicker.svelte # 信纸选择页
│   │   └── static/fonts/          # 自托管中文字体 (92 woff2 子集)
│   ├── backend/           # 后端 (Rust, axum + redis)
│   └── cli/               # CLI 工具 + shared 类型
├── design/                # 设计稿 + 首页截图
├── Dockerfile             # 多阶段构建 (前端编译→后端编译→Alpine 运行)
└── docker-compose.prod.yaml  # 生产部署配置
```

---

## 技术栈

- **前端**:SvelteKit 2 + Svelte 5(Runes 响应式)
- **后端**:Rust + axum + redis(valkey)
- **加密**:Web Crypto API(AES-GCM,客户端加密)
- **字体**:钟齐志莽行书(自托管 woff2 子集化)+ Caveat + Fira Mono
- **部署**:Docker(多阶段构建,最终镜像 ~24MB)

---

## 部署

本作采用 **「本地构建 + 镜像传输」** 的部署方式,适合小型服务器(2GB 内存跑不动 Rust 编译)。

**详细教程见 [`DEPLOY-SERVER.md`](./DEPLOY-SERVER.md)**——包含完整的踩坑记录和运维命令。

快速流程:
```
本地: docker build → docker save → yishunfa.tar (13MB)
服务器: docker load → docker compose up -d
```

---

## 本地开发

### 环境要求
- Node 22+ / pnpm 11+
- Docker(起 redis + 后端)

### 启动 dev
```bash
pnpm install
# 起 redis + 后端容器
docker compose -f docker-compose.dev.yaml up -d
# 起前端 dev server (自动代理 /api 到 :8000)
pnpm --filter @cryptgeon/web dev   # → http://localhost:3000
```

---

## 致谢

Fork 自 [cryptgeon](https://github.com/cupcakearmy/cryptgeon) by [@cupcakearmy](https://github.com/cupcakearmy)。
字体:钟齐志莽行书(SIL OFL)、Caveat(OFL)、Fira Mono(OFL)。

---

## License

GPL,继承自原项目 cryptgeon。
