#!/usr/bin/env bash
# 一键启动：后端编排服务 + 前端 3D 数字人页面
set -e
cd "$(dirname "$0")"

if [ ! -d backend/.venv ]; then
  echo "初始化后端依赖…"
  (cd backend && uv venv --python 3.10 && uv pip install -r requirements.txt)
fi

if [ ! -d frontend/node_modules ]; then
  echo "初始化前端依赖…"
  (cd frontend && npm install)
fi

(cd backend && .venv/bin/python run.py) &
BACK=$!
(cd frontend && npm run dev) &
FRONT=$!

trap 'kill $BACK $FRONT 2>/dev/null' EXIT INT TERM
echo ""
echo "后端 http://127.0.0.1:8080   前端 http://127.0.0.1:5173"
echo "按 Ctrl+C 停止"
wait
