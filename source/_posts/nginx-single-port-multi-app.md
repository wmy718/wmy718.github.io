---
title: 一台 Linux 虚拟机同时部署两个 Web 系统：从零上线 + Nginx 单端口中转实战复盘
date: 2026-12-15 17:28:26
categories:
  - 项目心得
tags:
  - Linux
  - Nginx
description: 这篇笔记复盘了如何在一台 Ubuntu 虚拟机上，让原有的云笔记和新上线的「研迹」科研协作系统共用一个对外端口。Nginx
  充当统一入口，按网址路径把请求分给不同的服务。文中记录了从打包上传到外网访问的过程，以及 Flutter Web
  部署到子路径、前后端接口转发和防火墙放行时踩过的坑。
---


---

# 一台 Linux 虚拟机同时部署两个 Web 系统：从零上线 + Nginx 单端口中转实战复盘

## 一、背景：我们要解决什么问题？

实验室有一台 Ubuntu 虚拟机，之前已经用 Docker 跑了一套「云笔记」系统，并通过校园网/路由器把外部端口映射到了虚拟机的 **`30088`** 端口。

现在要把我们新开发的 **「研迹」科研协作系统**（包含 **Flutter Web 前端 + Spring Boot 后端 + Spring AI Agent 服务**）也部署到同一台虚拟机上，要求：
1. **不影响原有云笔记系统**；
2. **只通过现有的 `30088` 这一个对外端口**，就能同时访问云笔记和研迹（包括前端页面、后端接口和 AI 问答）；
3. 外网 HTTPS 访问时，不能出现跨域报错或端口不通。

---

## 二、核心原理：Nginx 中转（反向代理）到底是干嘛的？

很多人第一次听“Nginx 反向代理”觉得很玄乎，其实把它理解成**写字楼大厅的前台分流员**就全懂了：

- **没有 Nginx 时**：每套系统各自占一个端口（云笔记占 `30088`，研迹前端占 `8088`，研迹后端占 `9090`），既难记端口号，外网又只给你开了一个入口，根本进不来。
- **加上 Nginx 后**：让 Nginx 一个人守在大门口（`30088` 端口），把所有外来的请求**按网址路径（URL）分流**给楼里的不同房间：

```text
用户浏览器（外网 https://xxx:33395/... 或内网 http://服务器IP:30088/...）
                          │
                          ▼
             ┌─────────────────────────┐
             │  宿主机 Nginx (:30088)   │  ← 唯一对外前台
             └─────────────────────────┘
               │          │          │
   访问 / ─────┘          │          └───── 访问 /yanji/api/...
   (默认路径)             │                 (后端接口)
      ▼                   ▼                     ▼
原云笔记 Docker      研迹前端静态文件       研迹 Java 后端 (:9090)
(127.0.0.1:30089)   (~/yanji/web/)               │
                                                 ▼
                                          AI Agent (:8091)
                                          (调用大模型 API)
```

### 为什么后端接口也要走 Nginx 的 `/yanji/api/` 中转？
这是外网部署最关键的一步，一举解决 **3 个大问题**：
1. **单端口穿透**：外网只映射了 `30088`，浏览器根本连不上 `9090`。走 `/yanji/api/` 后，请求先到 Nginx，再由 Nginx 在服务器内部转发给 `127.0.0.1:9090/api/`，外网只需开 1 个端口；
2. **避免 HTTPS 拦截**：外网是 `https://`，如果前端去请求 `http://...:9090`，浏览器会直接按“混合内容”拦截；走同域 `/yanji/api/` 全程都是 HTTPS；
3. **消灭跨域预检（提速翻倍）**：前后端变成同一个域名+端口，浏览器不再每次发请求前多发一次 `OPTIONS` 预检请求，页面切换更丝滑。

---

## 三、部署总流程（6 步搞定）

### 第 1 步：装环境 & 导数据库
在全新 Ubuntu 虚拟机上安装运行环境（因为后端是 Java 17、Agent 是 Java 21，直接装 **Java 21** 可向下兼容）：
```bash
sudo apt update && sudo apt install -y openjdk-21-jre-headless mysql-server redis-server nginx
sudo systemctl enable --now mysql redis-server
```
建库并导入建表 SQL（注意按顺序把基础表和增量表导全，避免运行后报缺表 `SQLSyntaxErrorException`）。

### 第 2 步：打包并上传成品
本地编译三件套：
- 后端 JAR（`backend-java-1.0.0.jar`）
- AI Agent JAR（`yanji-agent-0.1.0.jar` + 脱敏配置文件）
- Flutter Web 静态包（`flutter build web --release --no-web-resources-cdn --base-href="/yanji/"`）

> **踩坑记录 #1**：Windows 自带 OpenSSH 的 `scp` 在当前网络下传大文件到 2MB 会死锁。
> **解法**：在服务器临时起一个几行代码的 Python HTTP 接收脚本，本机用 `curl -T` 走局域网 HTTP 上传，100MB 只要十几秒，传完立刻关掉脚本。

### 第 3 步：启动后端（9090）和 AI Agent（8091）
用统一脚本 `start.sh` 后台拉起两个 Java 服务，重点避开 3 个坑：
1. **MySQL 时区初始化语法**：H2 默认是 `SET TIME ZONE 'UTC'`，切到 MySQL 必须改为 `export JDBC_INIT_SQL="SET time_zone = '+00:00'"`；
2. **后端与 Agent 内部通信**：后端要配对好 `AGENT_DISPATCH_URL=http://127.0.0.1:8091/internal/v1/tasks`、`INTERNAL_SERVICE_KEY` 和 `AGENT_RECEIVER_KEY`；
3. **Java 21 连外网 HTTPS 超时**：给 Agent 加上 `-Djava.net.preferIPv4Stack=true`，强制走 IPv4，解决调用大模型 API 时的 `ResourceAccessException`。

### 第 4 步：解决 Flutter Web 子路径 + 离线的 3 个经典坑
1. **离线中文字体变方块（`□□`）**：`ThemeData.light().textTheme` 默认带 `Roboto`，会覆盖全局中文字体。在 `ThemeData` 里显式设置 `fontFamily`、`fontFamilyFallback` 和 `textTheme.apply(fontFamily: 'YanjiSC')` 即可彻底解决；
2. **CanvasKit 路径写死根路径导致白屏**：`flutter_bootstrap.js` 默认把 `canvasKitBaseUrl` 写成 `"/canvaskit/"`，挂到 `/yanji/` 子路径下会被转发到原系统。把它改成 `"/yanji/canvaskit/"` 即可；
3. **Nginx 1.18 默认缺少 `.wasm` 类型**：导致浏览器拒绝执行 WebAssembly，在 Nginx 里给 `.wasm` 单独补上 `default_type application/wasm;` 即可。

### 第 5 步：和平接管 `30088` 端口（不破坏原云笔记）
原云笔记是 Docker 容器 `lab-notes-web-1`，占着宿主机的 `30088` 端口。
1. 备份原项目的 `compose.offline.json`（及 `.env`），把对外映射的 `30088` 改为内部端口 `30089`；
2. 只重建前端容器：`sudo docker compose -f /opt/lab-notes/compose.offline.json up -d --force-recreate web`（不动数据库容器）；
3. 启用宿主机 Nginx 配置监听 `30088`（见下文配置模板），重载 Nginx。

### 第 6 步：放行防火墙（最容易漏的一步！）
> **踩坑记录 #2**：以前云笔记是 Docker 容器，Docker 会自动改 `iptables` 绕过 Ubuntu 的 `ufw` 防火墙；换成宿主机 Nginx 监听 `30088` 后，外部请求全被 `ufw` 静默丢包超时！
> **解法**：1 行命令放行即可：
```bash
sudo ufw allow 30088/tcp
```

---

## 四、核心 Nginx 配置模板（可直接贴博客）

```nginx
server {
    listen 80 default_server;
    listen 30088 default_server;
    server_name _;
    client_max_body_size 100M;

    # 1. 研迹后端 API 同域代理（解决单端口、HTTPS、跨域三大问题）
    location /yanji/api/ {
        proxy_pass http://127.0.0.1:9090/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 180s;
    }

    # 2. 研迹 Flutter Web 前端（含 .wasm MIME 类型补全）
    location = /yanji {
        return 301 $scheme://$http_host/yanji/;
    }
    location ~ ^/yanji/(.*\.wasm)$ {
        alias /home/note/yanji/web/$1;
        types { }
        default_type application/wasm;
    }
    location /yanji/ {
        alias /home/note/yanji/web/;
        index index.html;
        try_files $uri $uri/ /yanji/index.html;
    }

    # 3. 原有实验室云笔记系统（转发给挪到 30089 的 Docker 容器）
    location / {
        proxy_pass http://127.0.0.1:30089;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

---

直接把上面这段复制到你的博客平台（CSDN / 知乎 / 语雀 / 个人博客）就能直接发了！需要补充哪块细节随时告诉我。