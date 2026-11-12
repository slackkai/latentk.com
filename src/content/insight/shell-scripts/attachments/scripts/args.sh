#!/usr/bin/env bash
grep -F ' ERROR ' "$1" | wc -l
