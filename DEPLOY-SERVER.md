# 一瞬筏部署方案（针对：华东2 CentOS 7.9 / 2核2GB）

## ⚠️ 重要：先加 swap（防构建时 OOM）

2GB 内存构建 Rust 可能紧张。先加 2GB swap 保险：

```bash
# 宝塔终端执行
dd if=/dev/zero of=/swapfile bs=1M count=2048
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
# 验证
free -h   # 应能看到 Swap 2.0G
```

---

## 第一步：装 Docker

CentOS 7.9 较老，建议**手动装 Docker CE**（宝塔的 Docker 管理器对老系统兼容性一般）：

```bash
# 安装依赖
sudo yum install -y yum-utils device-mapper-persistent-data lvm2

# 加阿里云 Docker 源（国内快）
sudo yum-config-manager --add-repo https://mirrors.aliyun.com/docker-ce/linux/centos/docker-ce.repo

# 安装
sudo yum install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

# 启动 + 开机自启
sudo systemctl start docker
sudo systemctl enable docker

# 验证
docker --version
docker compose version
```

### 配置镜像加速（必须，否则拉镜像超时）

```bash
sudo mkdir -p /etc/docker
sudo tee /etc/docker/daemon.json > /dev/null <<'EOF'
{
  "registry-mirrors": [
    "https://docker.1ms.run",
    "https://docker.xuanyuan.me",
    "https://docker.m.daocloud.io"
  ]
}
EOF
sudo systemctl restart docker
```

---

## 第二步：拉代码

```bash
cd /www/wwwroot   # 宝塔默认网站目录（没有就 mkdir -p /www/wwwroot）
git clone https://gitee.com/young-h/handwritten-letter.git yishunfa
cd yishunfa
```

---

## 第三步：构建并启动（约 10-20 分钟）

```bash
cd /www/wwwroot/yishunfa
docker compose -f docker-compose.prod.yaml up -d --build
```

- 首次 `--build` 编译 Rust + 构建前端，约 10-20 分钟
- 构建期间 `free -h` 看内存，有 swap 不怕 OOM
- 完成后 cryptgeon 监听在 `127.0.0.1:8080`

### 验证启动

```bash
# 容器状态
docker compose -f docker-compose.prod.yaml ps
# 应看到 redis 和 app 两个容器 running

# 后端响应
curl http://127.0.0.1:8080/api/status/
# 应返回 JSON（含 version/max_size 等）

# 看日志
docker compose -f docker-compose.prod.yaml logs -f app
# 看到 "listening on 0.0.0.0:8000" 之类说明成功
```

---

## 第四步：宝塔配置域名 + HTTPS + 反代

### 4.1 安全组放行端口
阿里云控制台 → 安全组 → 入方向添加：
- 80 (HTTP)
- 443 (HTTPS)
- 22 (SSH，已有)

### 4.2 宝塔添加站点
1. 宝塔面板 → **网站** → **添加站点**
   - 域名：你的域名
   - 根目录：默认即可
   - PHP版本：纯静态

### 4.3 配置反向代理
进入站点设置 → **反向代理** → **添加反向代理**：
- 代理名称：`yishunfa`
- 目标URL：`http://127.0.0.1:8080`
- 发送域名：`$host`
- 保存

### 4.4 申请 SSL
站点设置 → **SSL** → **Let's Encrypt**：
- 勾选域名 → 申请
- 申请成功后开启 **强制HTTPS**

### 4.5 如果反代后 /api 不通
站点设置 → 配置文件，确保 location 块：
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
1. ✅ 首页加载（古风背景 + 选信纸）
2. ✅ 选信纸 → 写信 → 创建 → 复制链接
3. ✅ 新窗口打开链接 → 看到密信按信纸渲染
4. ✅ 再打开 → "密信不存在"（阅后即焚）

> 必须 HTTPS，否则浏览器加密 API 不可用。

---

## 内存优化（2GB 服务器）

`docker-compose.prod.yaml` 已优化：
- Redis `tmpfs`（内存存储，不占磁盘）
- `SIZE_LIMIT: 2 MiB`（单条上限）

如需进一步限制 Redis 内存，编辑 compose 加：
```yaml
redis:
  command: valkey-server --save "" --appendonly no --maxmemory 256mb --maxmemory-policy allkeys-lru
```

运行时实际占用：
- Redis ~20-50MB
- cryptgeon 后端 ~20-40MB
- 合计 ~100MB（2GB 服务器绰绰有余）

---

## 常用运维命令

```bash
cd /www/wwwroot/yishunfa

docker compose -f docker-compose.prod.yaml ps        # 状态
docker compose -f docker-compose.prod.yaml logs -f app  # 日志
docker compose -f docker-compose.prod.yaml restart    # 重启
docker compose -f docker-compose.prod.yaml down       # 停止

# 更新代码后
git pull
docker compose -f docker-compose.prod.yaml up -d --build
```

---

## 常见问题

**Q: 构建失败 "No space left on device"？**
清理 Docker 缓存：`docker system prune -a`，或服务器磁盘不够（需至少 5GB 可用）。

**Q: 构建失败 OOM（被 kill）？**
确认 swap 已启用（`free -h` 看 Swap），swap 加大：`dd if=/dev/zero of=/swapfile2 bs=1M count=2048`。

**Q: 域名 502？**
检查 `docker compose ps` 容器在跑；`curl 127.0.0.1:8080` 通；安全组放行 80/443。

**Q: CentOS 7 Docker 装不上？**
CentOS 7 已 EOL，如 yum 源失效，换 vault 源或升级系统。实在不行考虑升级到 CentOS Stream / AlmaLinux。

**Q: 字体加载慢？**
正常。92 woff2 按 unicode-range 分段，只下载用到的字块（首封信几十KB）。
