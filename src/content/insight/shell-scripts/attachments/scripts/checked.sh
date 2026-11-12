#!/usr/bin/env bash
if [ "$#" -ne 1 ]; then
  printf '用法: bash checked.sh 日志文件\n' >&2
  exit 2
fi
if [ ! -f "$1" ] || [ ! -r "$1" ]; then
  printf '无法读取: %s\n' "$1" >&2
  exit 1
fi
grep -F ' ERROR ' "$1" | wc -l
