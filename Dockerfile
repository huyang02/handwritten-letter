# =============================================================================
# 国内网络加速构建：
#   1) Docker 拉基础镜像走的是 docker.io，需要在 daemon.json 里配置
#      "registry-mirrors" 加速（见同目录 README / 构建说明）。
#   2) npm/pnpm 用 npmmirror，apk 用 aliyun，cargo 用 sjtug sparse 镜像。
#   3) Rust 依赖单独分层缓存，改源码不必重编所有 crate。
#   4) 国内源全部绕过 daemon 代理(no_proxy)，否则代理会干扰国内直连。
# =============================================================================

# ----------------------------- FRONTEND -------------------------------------
FROM node:22-slim AS client
# 国内源绕过 daemon 代理(放最前，确保 pnpm install 直连 npmmirror)
ENV no_proxy="rsproxy.cn,registry.npmmirror.com,npmmirror.com,mirrors.aliyun.com,127.0.0.1,localhost"
ENV NO_PROXY="rsproxy.cn,registry.npmmirror.com,npmmirror.com,mirrors.aliyun.com,127.0.0.1,localhost"
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN npm config set registry https://registry.npmmirror.com && \
    npm install -g pnpm@11.5.0 --registry=https://registry.npmmirror.com

WORKDIR /tmp
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/frontend/package.json ./packages/frontend/
RUN pnpm config set registry https://registry.npmmirror.com && \
    pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build


# ------------------------------ BACKEND -------------------------------------
FROM rust:1.95-alpine AS backend
WORKDIR /tmp

# Alpine 包加速
RUN sed -i 's/dl-cdn.alpinelinux.org/mirrors.aliyun.com/g' /etc/apk/repositories && \
    apk add --no-cache libc-dev openssl-dev alpine-sdk

# cargo 使用 rsproxy（字节跳动）镜像，经实测最稳定（sjtug/ustc/tuna 常超时）
# 同时加长超时与重试，提高在弱网/代理下的成功率
# no_proxy 内联到 RUN 里（不加 ENV，避免破坏 apk 层缓存）
RUN no_proxy="rsproxy.cn,127.0.0.1,localhost" NO_PROXY="rsproxy.cn,127.0.0.1,localhost" \
    mkdir -p /usr/local/cargo && cat >> /usr/local/cargo/config.toml <<'EOF'
[source.crates-io]
replace-with = "rsproxy-sparse"

[source.rsproxy-sparse]
registry = "sparse+https://rsproxy.cn/index/"

[registries.rsproxy]
index = "https://rsproxy.cn/crates.io-index"

[net]
retry = 5
git-fetch-with-cli = true

[http]
timeout = 60
low-speed-limit = 10
EOF

# ---- 第 1 层：只编译依赖（命中缓存后几乎不再变化）----
COPY packages/backend/Cargo.toml packages/backend/Cargo.lock ./
RUN no_proxy="rsproxy.cn,127.0.0.1,localhost" NO_PROXY="rsproxy.cn,127.0.0.1,localhost" \
    mkdir -p src && \
    echo 'fn main() { println!("stub"); }' > src/main.rs && \
    RUSTFLAGS="-Ctarget-feature=-crt-static" cargo build --release && \
    rm -rf src target/release/cryptgeon target/release/deps/cryptgeon* target/release/.fingerprint/cryptgeon*

# ---- 第 2 层：复制真实源码，只增量编译业务代码 ----
COPY packages/backend/src ./src
RUN RUSTFLAGS="-Ctarget-feature=-crt-static" cargo build --release


# ------------------------------- RUNNER -------------------------------------
FROM alpine:3.20
WORKDIR /app
RUN sed -i 's/dl-cdn.alpinelinux.org/mirrors.aliyun.com/g' /etc/apk/repositories && \
    apk add --no-cache curl libgcc
COPY --from=backend /tmp/target/release/cryptgeon .
COPY --from=client /tmp/packages/frontend/build ./frontend
ENV FRONTEND_PATH="./frontend"
ENV REDIS="redis://redis/"
EXPOSE 8000
ENTRYPOINT [ "/app/cryptgeon" ]
