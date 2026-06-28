# 一瞬筏 · 宝塔部署方案（Linux + Docker + 域名 HTTPS）

> 适用于：宝塔面板 Linux 服务器 / Docker 一键部署 / 域名 + Let's Encrypt 免费 SSL

---

## 整体架构

```
用户浏览器 ──HTTPS──▶ 宝塔 Nginx(443) ──反代──▶ cryptgeon 容器(8080)
                                                      │
                                                      ▼
                                                   Redis 容器(6379, 仅内存)
```

cryptgeon 自带的 Dockerfile 会**同时构建前端（你的改编版）和后端（Rust）**，打包成一个镜像。Redis 单独跑。两个容器用 docker-compose 一键起。

---

## 第一步：宝塔装 Docker 管理器

1. 登录宝塔面板 → **软件商店**
2. 搜索 **Docker管理器** → 安装
3. 装好后，宝塔会自动配置好 docker + docker-compose

> 验证：宝塔终端执行 `docker --version` 和 `docker compose version`，都有输出即可。

---

## 第二步：拉取代码

在宝塔终端（或 SSH）执行：

```bash
# 建议放到 /www/wwwroot 下
cd /www/wwwroot
git clone https://gitee.com/young-h/handwritten-letter.git yishunfa
cd yishunfa
```

> 如果服务器拉 gitee 慢，可先在本机打包上传再解压。

---

## 第三步：构建并启动（首次约 10-20 分钟，编译 Rust）

```bash
cd /www/wwwroot/yishunfa
docker compose -f docker-compose.prod.yaml up -d --build
```

- `--build`：首次会用你的代码构建镜像（含改编前端 + Rust 后端），耗时较长
- `-d`：后台运行
- 构建完成后，cryptgeon 监听在 `127.0.0.1:8080`，Redis 在内部网络

**查看运行状态：**
```bash
docker compose -f docker-compose.prod.yaml ps     # 应显示两个容器 running
docker compose -f docker-compose.prod.yaml logs app  # 看后端日志，确认启动成功
```

> 验证后端：`curl http://127.0.0.1:8080/api/status/` 应返回 JSON。

---

## 第四步：宝塔配置 Nginx 反代 + HTTPS

1. 宝塔面板 → **网站** → **添加站点**
   - 域名：填你的域名（如 `yishunfa.example.com`）
   - 根目录：随意（反代用不到）
   - PHP版本：纯静态

2. 进入站点设置 → **反向代理** → **添加反向代理**
   - 代理名称：`yishunfa`
   - 目标URL：`http://127.0.0.1:8080`
   - 发送域名：`$host`
   - 保存

3. 站点设置 → **SSL** → **Let's Encrypt**
   - 勾选你的域名 → 申请
   - 申请成功后开启 **强制HTTPS**

4. **重要**：在站点配置文件（Nginx）里，确保反代能正确处理 `/api` 和 WebSocket。宝塔自动生成的反代配置一般够用，若 `/api` 不通，手动加：
   ```nginx
   location / {
       proxy_pass http://127.0.0.1:8080;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```

---

## 第五步：验证

访问 `https://你的域名`：
1. 首页加载正常（古风背景 + 选信纸页）
2. 选信纸 → 写信 → 创建 → 复制分享链接
3. **新窗口打开分享链接** → 能看到密信按信纸渲染
4. 再打开一次 → 提示"密信不存在"（阅后即焚生效）

> ⚠️ 必须用 HTTPS，否则浏览器的加密 API（WebCrypto）不可用。

---

## 服务器配置建议（你服务器较小）

`docker-compose.prod.yaml` 里已设：
- `SIZE_LIMIT: "2 MiB"`（单条密信上限，含文件）
- Redis 用 `tmpfs` 内存存储，不占磁盘

如需进一步节省内存，改 `docker-compose.prod.yaml`：
```yaml
redis:
  command: valkey-server --save "" --appendonly no --maxmemory 256mb --maxmemory-policy allkeys-lru
```

---

## 常用运维命令

```bash
cd /www/wwwroot/yishunfa

# 查看状态
docker compose -f docker-compose.prod.yaml ps

# 查看日志
docker compose -f docker-compose.prod.yaml logs -f app

# 重启
docker compose -f docker-compose.prod.yaml restart

# 停止
docker compose -f docker-compose.prod.yaml down

# 更新代码后重新构建
git pull
docker compose -f docker-compose.prod.yaml up -d --build
```

---

## 数据说明

- Redis 用 `tmpfs`（内存），**服务重启后所有密信清空**（这是 cryptgeon 的设计，阅后即焚语义）
- 没有持久化数据需要备份
- 没有数据库

---

## 常见问题

**Q: 构建失败 / 拉镜像慢？**
配置 Docker 镜像加速：宝塔 → Docker管理器 → 设置 → 注册镜像加速（阿里云/腾讯云）。

**Q: 域名访问 502？**
检查容器是否在跑（`docker compose ps`），检查 8080 端口（`curl 127.0.0.1:8080`），检查宝塔防火墙/安全组没拦 80/443。

**Q: 字体加载慢？**
正常。92 个 woff2 子集按 unicode-range 分段，浏览器只下载用到的字块（首封信几十 KB）。已做 `font-display: swap` 不会白屏。

**Q: 信纸图片加载慢？**
paper-1 已无损压缩到 565K。如还慢，可继续压 paper-3（292K）。

**Q: 想改配置（大小限制/标题等）？**
编辑 `docker-compose.prod.yaml` 的 `environment`，然后 `docker compose up -d` 重启。
