# 多人方格地图沙盒 — 服务器部署指南

基于 Node.js + WebSocket 的多人实时方格地图沙盒。服务端权威防越权：每个玩家只能控制归属自己的棋子。

## 一键部署

```bash
# 1. 把项目传到服务器（git clone / scp / rsync 均可）
git clone <你的仓库地址> multiplayer-map
cd multiplayer-map

# 2. 赋予执行权限（首次）
chmod +x deploy.sh

# 3. 启动（默认端口 3000）
./deploy.sh start

# 自定义端口
PORT=8080 ./deploy.sh start
```

启动后看到 `服务已启动 (PID xxxx)` 即成功。

## 多人测试访问

启动后，**其他玩家用 `http://<服务器IP>:<端口>` 访问**（不是 localhost）。

- 局域网测试：用服务器局域网 IP，如 `http://192.168.1.100:3000`
- 公网测试：用服务器公网 IP 或域名，如 `http://your-server.com:3000`

### ⚠️ 必须放行端口

多人访问需要开放服务器防火墙对应端口（默认 3000）：

```bash
# Ubuntu/Debian (ufw)
sudo ufw allow 3000/tcp

# CentOS/RHEL (firewalld)
sudo firewall-cmd --permanent --add-port=3000/tcp
sudo firewall-cmd --reload

# 云服务器还需在控制台安全组放行 3000 端口（阿里云/腾讯云/AWS 等）
```

## 常用命令

```bash
./deploy.sh start     # 启动
./deploy.sh stop      # 停止
./deploy.sh restart   # 重启
./deploy.sh status    # 查看运行状态
./deploy.sh logs      # 查看实时日志（Ctrl+C 退出）
./deploy.sh update    # 从 GitHub 拉取更新并重启服务
```

## 更新部署（推荐流程）

本地开发完成后，推送 stable 分支到 GitHub，再在服务器拉取更新：

```bash
# 本地：推送更新到 GitHub
git push origin stable:main

# 服务器：一键拉取并重启
./deploy.sh update
```

`deploy.sh update` 会自动依次执行：`git pull` → `npm install` → `./deploy.sh restart`。
```

## 环境要求

- **Node.js >= 18**（推荐 20+）
- 依赖仅 `ws` 一个 npm 包，`deploy.sh` 首次启动自动安装

## 生产部署建议（可选）

用 `PORT=80` 需 root 权限，或用 Nginx 反向代理：

```nginx
server {
  listen 80;
  server_name your-server.com;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;   # WebSocket 升级
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
  }
}
```

配 Nginx 后用 `PORT=3000 ./deploy.sh start` 起在内网，对外走 80 端口。

## 持久化运行（可选）

若希望服务器重启后自动拉起，可加 systemd 单元 `/etc/systemd/system/multiplayer-map.service`：

```ini
[Unit]
Description=Multiplayer Grid Map
After=network.target

[Service]
Type=simple
WorkingDirectory=/path/to/multiplayer-map
Environment=PORT=3000
ExecStart=/usr/bin/node server.js
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now multiplayer-map
```

## 测试多人效果

1. 自己浏览器开窗口 A，输入昵称+颜色加入
2. 让朋友（或自己换设备/无痕窗口）用 `http://<服务器IP>:<端口>` 开窗口 B，不同昵称加入
3. A 生成/移动棋子 → B 实时看到同步
4. B 点击 A 的棋子 → 提示"属于 XXX"，**无法操控**（验证防越权）
5. 各自可同时实时操控自己的多个棋子
