import { createJobs, runJobs, actJobs, createEnvironment, runEnvironment, actEnvironment, createScripts, runScripts } from './models.js';
const ran = (result, name, test = () => true) => result.traces.some(trace => trace.argv?.[0] === name && test(trace));
const step = (text, check, hint) => ({ text, check, hint });
const job = state => state.jobs[0];
const jobConfig = { create: createJobs, run: runJobs, act: actJobs, mode: 'jobs', chips: ['jobs -l', 'help'], help: 'sleep 秒数、sleep 秒数 &、jobs -l、bg %1、fg %1、kill %1、pid=$!、wait "$pid"、echo $?、pwd。Ctrl+C 中断，Ctrl+Z 暂停；推进按钮使用模拟时间。' };
const envConfig = { create: createEnvironment, run: runEnvironment, act: actEnvironment, mode: 'environment', chips: ['echo "$GREETING"', 'help'], help: '普通变量赋值、export、unset、command -v report、type -a report、report --version、./show-env.sh、bash set-env.sh、. ./set-env.sh、printf、echo。只运行文中给定的程序。' };
const scriptConfig = { create: createScripts, run: runScripts, mode: 'scripts', chips: ['cat "out/summary.txt"', 'help'], help: 'bash basic.sh、bash args.sh、bash checked.sh、bash report.sh；cat、printf、echo $?。练习运行给定脚本版本，完整代码可在真实 Bash 中编辑执行。' };
export const lessons = {
  'jobs-foreground': { ...jobConfig, title: '光标交给了 sleep', next: '暂停以后',
    tasks: [
      step('启动 <code>sleep 30</code>，看前台交给了谁。', c => c.state.foreground !== null, 'sleep 30'),
      step('用 Ctrl+C 中断这次等待。进程结束以后，提示符会回来。', c => job(c.state)?.code === 130, null),
      step('再执行 <code>pwd</code>，确认终端能接收下一条命令。', c => ran(c.result, 'pwd') && c.state.foreground === null, 'pwd'),
    ], done: 'sleep 已结束，Bash 接着处理下一条命令。Ctrl+C 的对象是前台任务。',
  },
  'jobs-resume': { ...jobConfig, title: '暂停不是结束', next: '需要结束后台', initial: ['sleep 30'],
    tasks: [
      step('先按 Ctrl+Z。观察 PID 与剩余时间是否还在。', c => job(c.state)?.state === 'stopped', null),
      step('执行 <code>jobs -l</code>，找出作业号与 PID。', c => ran(c.result, 'jobs'), 'jobs -l'),
      step('用 <code>bg %1</code> 在后台恢复它，再推进十秒。', c => c.result.action === 'advance' && job(c.state)?.state === 'running' && job(c.state)?.place === 'background' && job(c.state)?.remaining < 30, 'bg %1'),
      step('用 <code>fg %1</code> 把同一个作业带回前台。', c => c.state.foreground === job(c.state)?.pid, 'fg %1'),
      step('按 Ctrl+C 结束它，核对 PID 没有换成另一个。', c => job(c.state)?.code === 130, null),
    ], done: '暂停保留进程，bg 与 fg 改变运行位置；这一路都是同一个 PID。',
  },
  'jobs-stop': { ...jobConfig, title: '结束自己启动的后台任务', next: '离开这张进程表', initial: ['sleep 30 &'],
    tasks: [
      step('用 <code>pid=$!</code> 记下刚才后台进程的 PID。', c => c.state.vars.pid === c.state.lastPID, 'pid=$!'),
      step('用 <code>jobs -l</code> 核对当前窗口的作业。', c => ran(c.result, 'jobs'), 'jobs -l'),
      step('向这一个作业发送 TERM：<code>kill %1</code>。', c => job(c.state)?.code === 143, 'kill %1'),
      step('用 PID 等待并读回状态：<code>wait "$pid"; echo $?</code>。', c => ran(c.result, 'wait', t => t.status === 143) && c.result.stdout.trim() === '143', 'wait "$pid"; echo $?'),
    ], done: '作业号属于当前 shell，PID 属于进程。这里只操作自己启动的 sleep。',
  },
  'env-path': { ...envConfig, title: '两个同名程序，先找到哪一个？', next: '值留在窗口',
    tasks: [
      step('先执行 <code>type -a report</code>，看同名程序的候选。', c => ran(c.result, 'type') && c.state.lookup?.hits.length === 2, 'type -a report'),
      step('用 <code>report --version</code> 核对当前执行的是哪个版本。', c => c.result.stdout === 'report 2.0\n', 'report --version'),
      step('把 /usr/bin 放到前面：<code>PATH=/usr/bin:/usr/local/bin</code>。', c => c.state.vars.PATH === '/usr/bin:/usr/local/bin', 'PATH=/usr/bin:/usr/local/bin'),
      step('再查路径与版本：<code>command -v report; report --version</code>。', c => c.result.stdout === '/usr/bin/report\nreport 1.0\n', 'command -v report; report --version'),
    ], done: '程序都还在；改变的是搜索顺序与这次调用命中的路径。',
  },
  'env-export': { ...envConfig, title: '窗口里的值，子程序看不见', next: '脚本能改回', initial: ['GREETING=hello', './show-env.sh'],
    tasks: [
      step('将 GREETING 标记为导出：<code>export GREETING</code>。', c => c.state.exported.has('GREETING'), 'export GREETING'),
      step('重跑 <code>./show-env.sh</code>，检查子程序收到的值。', c => c.result.stdout === 'GREETING=hello\n', './show-env.sh'),
      step('只为这次调用改值：<code>GREETING=once ./show-env.sh</code>。', c => c.result.stdout === 'GREETING=once\n' && c.state.vars.GREETING === 'hello', 'GREETING=once ./show-env.sh'),
      step('不带临时赋值再运行，确认原值仍是 hello。', c => c.result.stdout === 'GREETING=hello\n', './show-env.sh'),
    ], done: 'export 决定能否继承；命令前的赋值只影响那次外部程序调用。',
  },
  'env-source': { ...envConfig, title: '在哪个 shell 里改变了值？', next: '给下一次排查', create: () => createEnvironment({ greeting: 'launcher' }),
    tasks: [
      step('先运行 <code>bash set-env.sh</code>，看哪个 shell 得到 from-script。', c => c.state.child?.vars.GREETING === 'from-script' && c.state.vars.GREETING === 'launcher', 'bash set-env.sh'),
      step('换成当前 shell 读取：<code>. ./set-env.sh</code>。', c => c.state.vars.GREETING === 'from-script', '. ./set-env.sh'),
      step('打开一个模拟新窗口，比较它与窗口 A 的值。', c => c.state.windowName === 'B', null),
      step('在新窗口执行 <code>echo "$GREETING"</code>，核对启动来源。', c => c.result.stdout === 'launcher\n', 'echo "$GREETING"'),
    ], done: '脚本子进程不会改回父 shell；source 改当前 shell，新窗口仍从它的启动来源继承。',
  },
  'script-args': { ...scriptConfig, title: '给了参数，脚本为什么没用它？', next: '先把输入', initial: ['bash basic.sh "data/run two.log"'],
    tasks: [
      step('运行参数版本：<code>bash args.sh "data/run two.log"</code>。', c => c.state.call?.program === 'args.sh' && c.result.stdout.trim() === '2', 'bash args.sh "data/run two.log"'),
      step('故意去掉路径引号，看看 $1 与 $# 变成了什么。', c => c.state.call?.parameters.length === 2 && c.result.stderr.includes('No such file'), 'bash args.sh data/run two.log'),
      step('恢复完整的一个路径参数，再读到两条错误记录。', c => c.state.call?.parameters.length === 1 && c.result.stdout.trim() === '2', 'bash args.sh "data/run two.log"'),
    ], done: '脚本只使用写在源码里的参数；带空格的路径要保住参数边界。',
  },
  'script-guard': { ...scriptConfig, title: '零行，是空结果还是坏输入？', next: '给结果一个', initial: ['bash args.sh missing.log'],
    tasks: [
      step('改用 checked.sh 读取缺失文件，观察退出状态。', c => c.state.call?.program === 'checked.sh' && c.result.status === 1, 'bash checked.sh missing.log'),
      step('不提供参数调用它，查看用法与状态 2。', c => c.result.status === 2 && c.result.stderr.includes('用法'), 'bash checked.sh'),
      step('读取确实存在的 empty.log：这次零行应是有效结果。', c => c.result.status === 0 && c.result.stdout.trim() === '0', 'bash checked.sh empty.log'),
    ], done: '缺少参数、读不到输入与空匹配，现在有可区分的结果。',
  },
  'script-repeat': { ...scriptConfig, title: '同一份输入，重跑会多出重复项吗？', next: '把脚本带到',
    tasks: [
      step('生成摘要：<code>bash report.sh run.log out</code>。', c => c.result.status === 0 && c.state.files['out/summary.txt']?.includes('3 sensor'), 'bash report.sh run.log out'),
      step('用 <code>cat out/summary.txt</code> 读回三项计数。', c => ran(c.result, 'cat') && c.result.stdout.trim().split('\n').length === 3, 'cat out/summary.txt'),
      step('再生成一次，检查摘要仍是三项。', c => c.state.call?.program === 'report.sh' && ran(c.result, 'bash') && c.state.files['out/summary.txt'].trim().split('\n').length === 3, 'bash report.sh run.log out'),
      step('换成缺失输入，核对旧摘要仍保留。', c => c.result.status === 1 && c.state.files['out/summary.txt'].includes('3 sensor'), 'bash report.sh missing.log out'),
    ], done: '正常重跑覆盖生成同一份摘要；输入检查失败时，在写文件以前就停止。',
  },
};
