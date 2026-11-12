#!/usr/bin/env bash
grep -F ' ERROR ' run.log | wc -l
