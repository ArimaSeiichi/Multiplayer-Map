#!/usr/bin/env bash
#
# deploy.sh — 多人方格地图沙盒 一键部署脚本
#
# 用法:
#   ./deploy.sh              # 默认端口 3000
#   PORT=8080 ./deploy.sh    # 自定义端口
#   PORT=80 ./deploy.sh      # 生产端口（需 root/管理员）
#
# 环境要求: Node.js >= 18 (推荐 20+)
# 部署后访问: http://<服务器IP>:<PORT>
#
set -e

# ---------- 配置 ----------
PORT="${PORT:-3000}"
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
LOG_FILE="$APP_DIR/server.log"
PID_FILE="$APP_DIR/server.pid"

cd "$APP_DIR"

# ---------- 颜色输出 ----------
if [ -t 1 ]; then
  GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; CYAN='\033[0;36m'; NC='\033[0m'
else
  GREEN=''; YELLOW=''; RED=''; CYAN=''; NC=''
fi
info()  { printf "${CYAN}[INFO]${NC} %s\n" "$1"; }
ok()    { printf "${GREEN}[OK]${NC} %s\n" "$1"; }
warn()  { printf "${YELLOW}[WARN]${NC} %s\n" "$1"; }
err()   { printf "${RED}[ERR]${NC} %s\n" "$1" >&2; }

# ---------- 命令分发 ----------
CMD="${1:-start}"
case "$CMD" in
  start)    ACTION="start" ;;
  stop)     ACTION="stop" ;;
  restart)  ACTION="restart" ;;
  status)   ACTION="status" ;;
  logs)     ACTION="logs" ;;
  update)   ACTION="update" ;;
  *) echo "用法: $0 {start|stop|restart|status|logs|update}"; exit 1 ;;
esac

# ---------- 辅助函数 ----------
is_running() {
  [ -f "$PID_FILE" ] || return 1
  local pid
  pid="$(cat "$PID_FILE" 2>/dev/null)"
  [ -n "$pid" ] || return 1
  kill -0 "$pid" 2>/dev/null
}

do_stop() {
  if is_running; then
    local pid
    pid="$(cat "$PID_FILE")"
    info "停止服务 (PID $pid)..."
    kill "$pid" 2>/dev/null || true
    # 优雅等待最多 5 秒
    for _ in 1 2 3 4 5; do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    # 仍未退出则强杀
    if kill -0 "$pid" 2>/dev/null; then
      warn "进程未优雅退出，强制终止"
      kill -9 "$pid" 2>/dev/null || true
    fi
    rm -f "$PID_FILE"
    ok "已停止"
  else
    warn "服务未在运行"
    rm -f "$PID_FILE"
  fi
}

do_start() {
  if is_running; then
    warn "服务已在运行 (PID $(cat "$PID_FILE"))"
    exit 0
  fi

  # 检查 Node
  if ! command -v node >/dev/null 2>&1; then
    err "未找到 Node.js，请先安装 Node.js >= 18"
    exit 1
  fi
  NODE_MAJOR=$(node -p "process.versions.node.split('.')[0]" 2>/dev/null || echo 0)
  if [ "$NODE_MAJOR" -lt 18 ]; then
    err "Node.js 版本过低 (当前 $(node -v))，需要 >= 18"
    exit 1
  fi

  # 安装依赖（若缺失）
  if [ ! -d "node_modules/ws" ]; then
    info "首次部署，安装依赖..."
    npm install --omit=dev --no-audit --no-fund --loglevel=error
    ok "依赖安装完成"
  fi

  # 端口占用检查
  if command -v ss >/dev/null 2>&1; then
    if ss -ltn 2>/dev/null | grep -q ":$PORT "; then
      err "端口 $PORT 已被占用，请用 PORT=<其他端口> $0 start"
      exit 1
    fi
  fi

  info "启动服务 (端口 $PORT)..."
  nohup env PORT="$PORT" node server.js > "$LOG_FILE" 2>&1 &
  echo $! > "$PID_FILE"
  sleep 1

  if is_running; then
    ok "服务已启动 (PID $(cat "$PID_FILE"))"
    echo
    echo "  访问地址:  http://<服务器IP>:$PORT"
    echo "  日志文件:  $LOG_FILE"
    echo "  停止服务:  $0 stop"
    echo "  查看状态:  $0 status"
    echo
    echo "  提示: 多人测试时，让其他玩家用 http://<本机公网/局域网IP>:$PORT 访问"
  else
    err "启动失败，查看日志: $LOG_FILE"
    tail -n 20 "$LOG_FILE" 2>/dev/null
    exit 1
  fi
}

do_status() {
  if is_running; then
    ok "运行中 (PID $(cat "$PID_FILE"), 端口 $PORT)"
  else
    warn "未运行"
    exit 1
  fi
}

do_logs() {
  if [ -f "$LOG_FILE" ]; then
    tail -n 50 -f "$LOG_FILE"
  else
    warn "无日志文件"
  fi
}

do_update() {
  info "从 GitHub 拉取最新代码..."
  if ! git pull origin main 2>&1; then
    err "拉取失败：请检查网络连接和 git 配置 (git remote -v)"
    exit 1
  fi
  ok "代码已同步"

  # 安装/更新依赖
  info "检查依赖..."
  npm install --omit=dev --no-audit --no-fund --loglevel=error
  ok "依赖已更新"

  # 若服务在运行则重启，否则提示启动
  if is_running; then
    info "服务运行中，执行重启..."
    do_stop
    # 短暂等待端口释放
    sleep 1
    do_start
  else
    info "服务未运行，执行启动..."
    do_start
  fi
}

# ---------- 执行 ----------
case "$ACTION" in
  start)   do_start ;;
  stop)    do_stop ;;
  restart) do_stop; do_start ;;
  status)  do_status ;;
  logs)    do_logs ;;
  update)  do_update ;;
esac
