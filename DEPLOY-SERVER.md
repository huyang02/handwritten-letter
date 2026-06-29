# 一瞬筏 · 部署教程与踩坑记录

> 本文档记录了在 **2GB 小内存服务器(华东2 / 阿里云 ECS)** 上部署「一瞬筏」的**完整流程 + 实测踩坑**。
> 采用 **「本地构建镜像 + 上传 tar」** 方案,适合跑不动 Rust 编译的小服务器。
>
> 最后更新:2026-06-29(实战部署成功后整理)

---

## 📋 目录

- [部署架构总览](#部署架构总览)
- [核心设计决策](#核心设计决策)
- [第一步:本地构建镜像](#第一步本地构建镜像)
- [第二步:服务器导入镜像](#第二步服务器导入镜像)
- [第三步:宝塔反向代理 + HTTPS](#第三步宝塔反向代理--https)
- [第四步:验证](#第四步验证)
- [更新流程(改完代码后)](#更新流程改完代码后)
- [踩坑实录(必看)](#踩坑实录必看)
- [常用运维命令](#常用运维命令)
- [清理与磁盘优化](#清理与磁盘优化)

---

## 部署架构总览

```
                          ┌─────────────────────────────────────┐
   本地电脑(Windows+WSL2) │   服务器(阿里云 ECS 2GB)            │
                          │                                     │
  源代码 (cryptgeon/)     │   /www/wwwroot/ysfDeply/            │
       │                  │   ├── yishunfa.tar  ← 你上传的镜像  │
       ▼ docker build     │   └── docker-compose.yml            │
  yishunfa:latest         │                                     │
       │                  │   容器:                              │
       ▼ docker save      │   ├── app   (127.0.0.1:8181:8000)   │
  yishunfa.tar (13MB)     │   └── redis (内存存储)              │
       │                  │            ▲                        │
       └──── 上传 ────────►│   宝塔 nginx 反代                   │
                          │   80/443 → 127.0.0.1:8181           │
                          │            ▲                        │
                          │      域名 (HTTPS)                   │
                          └─────────────────────────────────────┘
```

**关键点**:
- 编译在你本地电脑完成,服务器只负责运行
- 容器只监听 `127.0.0.1:8181`(不对外),外网通过 nginx 反代访问
- 最终镜像只有 ~24MB,服务器零负担

---

## 核心设计决策

### 为什么不用「服务器直接构建」?

cryptgeon 原生支持 `docker compose up --build`,在服务器上直接构建。**但 2GB 服务器编译 Rust 会 OOM**(内存不足被杀)。即使加 swap,首次编译也要 15-30 分钟,且不稳定。

所以本作改用**本地构建 + 传 tar**:
- 本地电脑(算力强)完成编译
- 服务器(算力弱)只跑编译好的二进制
- 13MB 的 tar 几秒导入,服务器零负担

### 为什么用 `127.0.0.1:8181` 而不是直接对外?

容器端口绑定 `127.0.0.1:8181:8000`,**只监听本机回环**,公网无法直连。所有外网流量必须经 nginx 反代。好处:
1. **安全**:app 不直接暴露,无法绕过 nginx
2. **统一入口**:HTTPS、限流、日志都在 nginx 层
3. **不需要开 8181 端口**:防火墙/安全组不用放行 8181

---

## 第一步:本地构建镜像

> ⚠️ 这一步在**你的本地电脑**做,需要 Docker + VPN(Clash 等)。

### 1.1 前提:Docker daemon 走代理(国内必须)

**为什么**:Docker Hub 从 2024 年 6 月起对中国 IP 限速/封锁,直连会卡死(实测下载 rust 镜像卡 21 分钟)。

在 WSL2 里给 Docker daemon 配代理(一次性,永久生效):

```bash
# 在 WSL2 (Ubuntu) 里执行,需要 sudo
sudo mkdir -p /etc/systemd/system/docker.service.d
sudo tee /etc/systemd/system/docker.service.d/proxy.conf > /dev/null <<'EOF'
[Service]
Environment="HTTP_PROXY=http://127.0.0.1:7890"
Environment="HTTPS_PROXY=http://127.0.0.1:7890"
Environment="NO_PROXY=localhost,127.0.0.1,::1"
EOF
sudo systemctl daemon-reload
sudo systemctl restart docker
```

> 💡 `7890` 是 Clash 默认 HTTP 代理端口,改成你自己的。前提是 Clash 开着且 WSL2 能转发到 Windows 的 Clash(见踩坑实录)。

### 1.2 构建镜像

```bash
cd /mnt/d/学习资料/shouxieproject/cryptgeon
docker build -t yishunfa:latest -f Dockerfile .
```

- **首次构建**:约 5-15 分钟(下基础镜像 + 编译 Rust)
- **后续构建**:约 1-2 分钟(依赖已缓存,见踩坑「分层缓存」)

### 1.3 导出 tar

```bash
docker save yishunfa:latest -o /mnt/d/学习资料/shouxieproject/yishunfa.tar
```

得到 `yishunfa.tar`(约 13MB)。这就是要上传到服务器的唯一文件。

### 1.4 Dockerfile 已做的优化(备查)

| 优化点 | 位置 | 作用 |
|--------|------|------|
| Rust 依赖分层缓存 | Dockerfile | 改业务代码不重编依赖,秒级增量 |
| cargo 国内镜像(rsproxy) | Dockerfile | 拉 crates 快几十倍 |
| apk 用阿里云 | Dockerfile | Alpine 装包快 |
| npm/pnpm 用 npmmirror | Dockerfile | 装前端依赖快 |
| 多阶段构建 | Dockerfile | 最终镜像不含编译器,仅 ~24MB |

---

## 第二步:服务器导入镜像

> 这一步在**服务器宝塔终端**做。

### 2.1 上传 tar

宝塔面板 → 文件 → 进入 `/www/wwwroot/ysfDeply/` → 上传 `yishunfa.tar`。

### 2.2 准备 docker-compose.yml

在 `/www/wwwroot/ysfDeply/` 创建 `docker-compose.yml`:

```yaml
services:
  redis:
    image: valkey/valkey:7-alpine
    command: valkey-server --save "" --appendonly no
    tmpfs:
      - /data
    restart: unless-stopped

  app:
    image: yishunfa:latest
    depends_on:
      - redis
    environment:
      REDIS: "redis://redis/"
      SIZE_LIMIT: "2 MiB"
      MAX_VIEWS: "100"
      MAX_EXPIRATION: "360"
      ALLOW_ADVANCED: "true"
      ALLOW_FILES: "true"
      THEME_PAGE_TITLE: "一瞬筏"
      VERBOSITY: "warn"
    ports:
      - "127.0.0.1:8181:8000"
    restart: unless-stopped
```

> 💡 `docker-compose.yml` 内容与仓库里的 `docker-compose.prod.yaml` 一致。端口 `8181` 可改成任意未占用端口。

### 2.3 导入镜像 + 启动

**逐条执行**(不要一次性粘贴多行,宝塔终端会吞输出):

```bash
cd /www/wwwroot/ysfDeply
docker load -i yishunfa.tar
```
看到 `Loaded image: yishunfa:latest` 后:
```bash
docker compose up -d
```
看到 `Container ysfdeply-app-1 Started` 即成功。

### 2.4 验证容器

```bash
docker compose ps
```
应看到 app 和 redis 都 `Up`:
```
ysfdeply-app-1     yishunfa:latest   Up X minutes   127.0.0.1:8181->8000/tcp
ysfdeply-redis-1   valkey/valkey:7-alpine   Up X minutes   6379/tcp
```

```bash
curl -I http://127.0.0.1:8181/
```
返回 `HTTP/1.1 200 OK` 即正常。

---

## 第三步:宝塔反向代理 + HTTPS

### 3.1 域名解析(必须先做)

在域名服务商控制台添加 A 记录:
- 记录类型:`A`
- 主机记录:你的子域名(如 `snap`)
- **记录值:服务器的「公网 IP」**(不是内网 IP!见踩坑实录)

验证(本地电脑 ping):
```bash
ping snap.yourdomain.com
# 应显示服务器的公网 IP
```

### 3.2 宝塔创建反向代理

宝塔面板 → **网站** → 不用建 PHP/HTML 站点,直接用 **「反向代理」** 功能:
- 域名:`snap.yourdomain.com`
- 目标URL:`http://127.0.0.1:8181`
- 发送域名:`$host`

### 3.3 放行端口

阿里云安全组 + 宝塔防火墙,放行:
- **80**(HTTP)
- **443**(HTTPS)
- 22(SSH,通常已开)

**不要放行 8181**(容器只监听 127.0.0.1,放行了也没用,反而有安全风险)。

### 3.4 申请 SSL 证书(必须!)

> ⚠️ **cryptgeon 前端加密依赖 Web Crypto API,只在 HTTPS(或 localhost)下可用**。HTTP 下 `crypto.subtle` 为 undefined,会导致「信件创建失败」(控制台报 `Cannot read properties of undefined (reading 'generateKey')`)。**必须 HTTPS**。

宝塔 → 站点 → **SSL** → **Let's Encrypt** → 勾选域名 → 申请 → 开启 **强制 HTTPS**。

申请前提:域名已解析到服务器公网 IP,且 80 端口可从外网访问(Let's Encrypt 要验证域名归属)。

---

## 第四步:验证

访问 `https://snap.yourdomain.com`:

1. ✅ 首页加载(古风背景 + 选信纸)
2. ✅ 选信纸 → 写信 → 创建 → 复制链接
3. ✅ 新窗口打开链接 → 看到密信按**所选信纸**渲染(不是默认素笺)
4. ✅ 再打开 → 「密信不存在」(阅后即焚生效)

---

## 更新流程(改完代码后)

改完代码后,只需更新镜像,服务器端极简:

### 本地
```bash
cd /mnt/d/学习资料/shouxieproject/cryptgeon
docker build -t yishunfa:latest -f Dockerfile .
docker save yishunfa:latest -o /mnt/d/学习资料/shouxieproject/yishunfa.tar
```

### 服务器
```bash
cd /www/wwwroot/ysfDeply
docker load -i yishunfa.tar
docker compose up -d --no-deps --force-recreate app
```

> 💡 `--no-deps --force-recreate app`:只重建 app 容器(不碰 redis),12 秒搞定,避免 `compose up` 卡在 redis 镜像校验上(见踩坑实录)。

### 验证镜像确实更新了
```bash
docker compose ps
# IMAGE 列应显示 yishunfa:latest,CREATED 是刚刚
```

---

## 踩坑实录(必看)

### 🕳 坑 1:Docker 拉镜像卡 21 分钟(国内网络)

**现象**:`docker build` 时 `FROM rust:1.95-alpine` 这一步卡死,21 分钟只下了一半。

**原因**:Docker Hub 从 2024 年 6 月对中国 IP 限速/封锁。daemon.json 里配的国内 registry-mirror(`docker.1ms.run` 等)**全部失效**(实测全部返回 000)。

**解决**:给 Docker daemon 配代理(见第一步 1.1)。靠 VPN/Clash 走 docker.io。

**验证**:`docker info | grep -A4 'Registry Mirrors'` 看代理是否生效;`HTTPS_PROXY=... docker pull alpine` 测速。

---

### 🕳 坑 2:cargo 下载 crates 超时

**现象**:Rust 编译阶段,cargo 从 crates.io 下载每个 crate 都 30 秒超时,最终失败。

**原因**:sjtug 等国内 cargo 镜像不稳定。

**解决**:Dockerfile 里把 cargo 镜像换成 **rsproxy(字节跳动)**,实测最稳定(0.16 秒响应)。

```toml
[source.crates-io]
replace-with = "rsproxy-sparse"
[source.rsproxy-sparse]
registry = "sparse+https://rsproxy.cn/index/"
```

---

### 🕳 坑 3:DNS 解析到「内网 IP」

**现象**:域名 ping 出来的 IP 是 `172.24.x.x`(内网),外网根本访问不到。

**原因**:在域名解析控制台填了服务器的**私有 IP**,应该填**公网 IP**。

**解决**:
```bash
curl ifconfig.me   # 在服务器上获取真实公网 IP
```
把域名 A 记录的值改成这个公网 IP。

---

### 🕳 坑 4:宝塔终端多行命令无输出

**现象**:把多条命令一次性粘贴进宝塔网页终端,只有第一条执行,后面的没输出(像没跑)。

**原因**:宝塔网页终端对多行粘贴处理有问题。

**解决**:**逐条执行**,每条单独粘贴 + 回车。

---

### 🕳 坑 5:浏览器报 `generateKey` undefined(信件创建失败)

**现象**:首页能打开,点创建报错 `Cannot read properties of undefined (reading 'generateKey')`。

**原因**:页面用 HTTP 加载,Web Crypto API(`crypto.subtle`)**只在 HTTPS 或 localhost 下可用**,HTTP 下为 undefined。

**解决**:必须配 SSL 证书开 HTTPS(见第三步 3.4)。这是架构决定的,不是 bug。

---

### 🕳 坑 6:`docker compose up -d` 卡住无响应

**现象**:`docker load` 后跑 `docker compose up -d`,一直不返回(卡住)。

**原因**:compose 会校验所有服务的镜像(包括 redis 的 `valkey/valkey`),如果服务器拉 docker hub 慢,会卡在镜像校验上。

**解决**:用 `--no-deps --force-recreate app` 只重建 app 容器,跳过 redis 校验:
```bash
docker compose up -d --no-deps --force-recreate app
```
12 秒完成。

---

### 🕳 坑 7:更新镜像后服务没变(还是旧的)

**现象**:`docker load` 新镜像后,`compose up -d`,但访问还是旧版本。

**原因**:`compose up -d` 卡住没完成,旧容器还在跑旧镜像(看 `docker compose ps` 的 IMAGE 是旧 ID + CREATED 是几小时前)。

**解决**:用 `--force-recreate app` 强制重建容器(见更新流程)。

---

### 🕳 坑 8:浏览器看到旧页面(缓存)

**现象**:服务器明明更新了,但浏览器看到的还是旧的。

**原因**:浏览器缓存了旧的 HTML/JS。

**解决**:强制刷新 `Ctrl+Shift+R`(Win)/ `Cmd+Shift+R`(Mac),或用无痕窗口。

---

### 🕳 坑 9:信纸选择没生效(发出去变默认素笺)

**现象**:写信选了星笺,发出去打开却显示素笺。

**原因**:打开密信页面(`routes/note/[id]/+page.svelte`)解密后,把后端返回的 `meta` 丢弃了,硬编码重建为 `{ type: 'text' }`,导致 `paper` 字段丢失。

**解决**:解密后保留后端的完整 `meta`(`meta: data.meta`),不要重建。

**已修复**(2026-06)。

---

### 🕳 坑 10:WSL2 里 Docker 连不上 Clash 代理

**现象**:配了 daemon 代理 `127.0.0.1:7890`,但 WSL2 里 Docker 还是拉不动镜像。

**原因**:WSL2(NAT 模式)的 `127.0.0.1` 默认指自己,不是 Windows 的 Clash。需要 WSL2 的 localhost 转发机制(Win11 较新版本默认开启)。

**验证**:
```bash
# WSL2 里测,直连 google
curl -s -o /dev/null -w '%{http_code}' --max-time 5 --noproxy '*' https://google.com
# 返回 000 = 直连被墙(正常);返回 200 = TUN 模式全局翻墙
```

**解决**:
- **方案 A(推荐)**:保持 HTTP 代理模式,配 daemon 代理(本方案)。Clash 开着即可,Docker 自动走。
- **方案 B**:Clash 开 TUN 模式,全局自动翻墙,无需配代理(但费 VPN 流量,影响国内站点速度)。

---

## 常用运维命令

> 以下命令都在 `/www/wwwroot/ysfDeply/` 下执行。

```bash
cd /www/wwwroot/ysfDeply

# 看状态
docker compose ps

# 看实时日志
docker compose logs -f app

# 重启 app(不碰 redis)
docker compose restart app

# 完全停止
docker compose down

# 重新拉起
docker compose up -d
```

---

## 清理与磁盘优化

### 服务器端(小磁盘注意)

```bash
# 清理未使用的镜像/容器/缓存
docker system prune -f
docker builder prune -f

# 看占用
docker system df
df -h
```

### 本地(可选)

删除测试用的预览镜像、构建缓存:
```bash
docker rmi yishunfa:preview    # 删预览镜像
docker builder prune --all -f  # 清所有构建缓存(下次构建会重新编译)
```

---

## 关于 SIZE_LIMIT(单条密信大小)

`docker-compose.yml` 里 `SIZE_LIMIT: "2 MiB"` 控制单条密信上限。

**权衡**:
- 调大(如 8 MiB)→ 能传更多/更大的图片,但服务器内存占用增加
- 调小(如 2 MiB)→ 服务器能存更多密信,但单条内容受限

**注意**:文件传输前会**加密 + Base64 编码,体积膨胀约 33%**。所以 2 MiB 实际只能传约 1.5 MiB 的原图。3 张手机原图大概率超限。

改大小不用重新构建镜像,改 compose 后重启即可:
```bash
# 编辑 docker-compose.yml 改 SIZE_LIMIT
docker compose up -d
```

---

## 附录:WSL2 + Clash 网络原理(扩展)

### 两种 Clash 模式

| 模式 | 工作方式 | 是否需配代理 |
|------|----------|--------------|
| **HTTP 代理**(监听 7890) | 只有指向 7890 的程序才翻墙 | ✅ 每个程序要单独配(Docker 已配 systemd) |
| **TUN 模式**(虚拟网卡) | 所有流量自动走 VPN | ❌ 全局自动,零配置 |

### WSL2 的 127.0.0.1 转发

WSL2(NAT 模式)的 `127.0.0.1` 默认指自己。但 Win11 较新版本有 **localhost 转发机制**,把 WSL2 对 `127.0.0.1` 的访问转发到 Windows。所以 WSL2 里的 Docker 能通过 `127.0.0.1:7890` 访问到 Windows 的 Clash。

**生效条件**:Clash 开着 + WSL2 服务正常启动。重置 WSL 会丢失配置(需重跑 daemon 代理命令)。

### 为什么用 VPN 而不是国内镜像?

2024 年 6 月后,国内几乎所有免费 Docker registry-mirror 被关停或限速(阿里云/腾讯云要企业认证,1ms/daocloud 时灵时不灵)。**VPN 是当前最稳定的方案**。cargo/apk/npm 还能用国内镜像(它们是包管理器,允许镜像),但 Docker Hub 不行(中转站靠第三方搭,纷纷关了)。

---

## 附录:为什么服务器不需要源码

Docker 镜像 = **成品**。所有源代码在本地 `docker build` 时已编译、打包进镜像。服务器只需 `docker load` 导入 tar + 运行,**从头到尾没见过源代码**。

这就是为什么:
- 服务器不需要 Rust 编译器、Node.js、pnpm
- 服务器不需要源代码项目
- 改 1 个文件还是改 100 个文件,对服务器都是「传一个 tar + 重启」
