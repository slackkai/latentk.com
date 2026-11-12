---
title: '同一条命令，为什么换个窗口就不行：环境从哪里来'
date: 2026-11-12
description: '先查命令实际指向哪里，再比较当前 shell 与子程序收到的变量，最后看 source 改变的究竟是哪一个窗口。'
tags: [linux, terminal, bash, tutorial]
cover: ./attachments/cover.webp
series:
  name: '渐进式命令行'
  order: 6
draft: false
---

你在一个窗口里运行工具，一切正常。换个窗口，同样的命令却找不到，或者报出了另一个版本。

先不急着重新安装。两次输入看起来一样，**启动它们的环境可能不同**。

:::postit[这一篇用两个同名的示例程序]{tip}
这一篇接在[进程与作业](../shell-jobs/index.md)之后。练习里虚构了两个 report 程序：一份在 `/usr/local/bin`，另一份在 `/usr/bin`。它们的版本号用于教学，不是你电脑上真实安装的软件。

真实练习使用 Bash，Windows 可用 Git Bash；macOS 默认 shell 若是 zsh，可先运行 bash。所有 PATH 改动先在练习窗口临时尝试，不需要修改真实的启动配置文件。示例脚本源码可在练习中展开，也可以下载到本机。
:::

## 先查，这个名字实际指向哪里

执行 `report --version`，得到 `report 2.0`。可另一份安装记录里写的是 `1.0`。命令到底找到哪份文件了？

先用：

```bash
type -a report
command -v report
```

type 帮你看命令名怎样被解释；`-a` 可以列出候选。command 的 `-v` 则报告当前找到的命令。对本篇只有两份外部程序的例子，结果会指向具体路径。

接着才看 **PATH**。它保存一串用冒号分隔的目录，告诉 shell 在哪里寻找不带路径的外部命令。这里先查 `/usr/local/bin`，再查 `/usr/bin`，于是先找到 report 2.0。

:::layout{wide}
::embed[查候选、运行版本、改变搜索顺序，再核对实际命中的路径。]{page=./attachments/path}
:::

你改的是这个窗口里的搜索顺序。两份程序都还在，并没有因为赋值被重新安装或删除。

真实项目出问题时，也先留下两条证据：命令报告的路径，以及它实际运行的版本。仅凭“软件已经装了”还不能说明当前窗口调用的是它。

:::fold[type 的结果不一定是一条文件路径]
同一个名字可能是别名、函数、shell 内置命令，或外部程序。外部程序的 PATH 查找也可能涉及 Bash 的命令哈希。本篇模型只放了两份外部 report，没有模拟别名、函数和哈希缓存。

如果真实 type 输出的是函数或别名，先查它的定义，别把所有同名问题都归因于 PATH。
:::

## 值留在窗口里，程序为什么看不见

在当前 shell 保存一句问候：

```bash
GREETING=hello
```

你能用 `echo "$GREETING"` 读到 hello。可是启动一个示例子程序，它却报告“未传入”：

```bash
./show-env.sh
```

这个示例只做一件事：打印自己收到的 GREETING。源码在练习里可以展开；还不需要会写脚本，就能观察这次调用。

原因是：**shell 里的普通变量，与传给外部程序的环境变量，有一层区别。** 新程序会继承启动时给它的环境；并非 shell 中每个变量都会传下去。

把这个变量标记为导出：

```bash
export GREETING
./show-env.sh
```

现在子程序收到 hello。export 不会重新运行刚才的程序，也不会把值补进它上一次的启动记录；需要再启动一次，才有新的环境快照。

:::layout{wide}
::embed[比较本地变量、导出变量与临时赋值，每次都看子程序实际收到什么。]{page=./attachments/export}
:::

只想为某一次调用换个值，可以写：

```bash
GREETING=once ./show-env.sh
```

这次子程序收到 once，而 shell 原来的 GREETING 仍是 hello。不带前缀再运行，就又收到 hello。这个用法很适合先验证某个设置是否有效，再决定要不要长期配置。

环境沿启动关系传递。你后来修改 shell 的变量，不会自动修改已经启动的其他进程的环境；子程序里的修改也不会自动倒灌回父进程。[Bash 的环境说明](https://www.gnu.org/software/bash/manual/html_node/Environment.html)解释了导出与命令前赋值的范围。

## 脚本能改回当前窗口吗

另一份示例 `set-env.sh` 里写了：

```bash
GREETING=from-script
export GREETING
```

你用 `bash set-env.sh` 运行它，随后在原窗口里打印 GREETING，却没有变成 from-script。

这次修改发生在**新启动的子 shell**里。它可以继续把新值传给自己的孩子，但不能靠 export 改写父 shell 的变量。

如果确实要让当前 shell 读取这些命令，用：

```bash
. ./set-env.sh
```

前面那个独立的点是命令，也叫 source；后面的 `./` 是路径。这次不另启动一个子 shell，而是在当前 shell 中执行文件里的命令，所以当前值改变了。

:::layout{wide}
::embed[比较 bash 执行与当前 shell 读取，再打开一个来自原启动环境的新窗口。]{page=./attachments/source}
:::

练习把新窗口的启动来源明确设成 GREETING=launcher。窗口 A 里 source 得到 from-script，不会替启动器改值，因此窗口 B 仍从 launcher 开始。

真实的新终端还可能读取启动文件，所以不保证与这里的三个字面值相同。稳定的判断是：**先问哪个进程启动了它，再问它读了哪些配置。**

:::postit[source 会影响当前 shell]{warn}
source 不只读取变量，也会在当前 shell 执行文件中的其他命令。使用之前先看文件内容；这一篇只 source 你刚检查过的两行示例，不需要执行网上未知的初始化片段。
:::

:::fold[该改 .bashrc，还是 .bash_profile？]
Bash 会根据是否交互、是否登录等条件读取不同的启动文件；某些配置还会显式读取其他文件。终端应用怎样启动 shell 也会影响路径。

先在当前窗口临时验证需要的值，再查 [Bash 启动文件说明](https://www.gnu.org/s/bash/manual/bash.html#Bash-Startup-Files)与自己的配置。不要为了一个 PATH 问题，把相同内容无区别地塞进所有文件。
:::

## 给下一次排查留四条记录

<a href="./attachments/scripts/show-env.sh" download="show-env.sh">下载 show-env.sh</a> 和 <a href="./attachments/scripts/set-env.sh" download="set-env.sh">set-env.sh</a>，放到一个新的练习目录里。在真实 Bash 中先执行：

```bash
unset GREETING
GREETING=hello
bash show-env.sh
export GREETING
bash show-env.sh
GREETING=once bash show-env.sh
echo "$GREETING"
```

前三次子程序输出应分别是“未传入”、hello、once；最后当前 shell 仍打印 hello。然后分别用 `bash set-env.sh` 与 `. ./set-env.sh`，核对父 shell 是否改变。这里用 bash 读取文件，不需要给下载脚本加执行权限；浏览器示例中的直接执行由模型准备好。

回到真实工具时，留下四条记录：

| 记录 | 用来区分什么 |
| --- | --- |
| 命令实际指向哪里 | 同名程序、别名、函数或不同安装位置 |
| 实际版本 | 这一次启动的是哪份程序 |
| 当前窗口的重要变量 | shell 手头持有什么设置 |
| 程序收到的环境 | 哪些值真正传了下去 |

本篇模型只有固定的外部程序、普通变量与导出关系，没有完整的 shell 启动文件、别名、函数、权限或安装管理。它帮助解释调用；真实电脑仍要用本机输出核对。技术说明核验于 2026-10-03。

环境理清后，就可以把重复的操作留成文件：[写出第一个可以重跑的脚本](../shell-scripts/index.md)。
