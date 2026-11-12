import { scenes, PIPE, REPORT } from './scenes.js';

const ran = (c, name, predicate = () => true) => c.result.traces.some(t => t.argv?.[0] === name && predicate(t));
const read = file => c => ran(c, 'cat', t => t.status === 0 && t.argv.includes(file));
const checked = id => c => scenes[id].check(c.state, c.result);
const step = (text, check, hints, command) => ({ text, check, hints, command });
const target = id => step(scenes[id].task, checked(id), scenes[id].hints, scenes[id].hints.at(-1));
const inspect = file => step(`读回 ${file}，核对刚才保存的内容。`, read(file), ['先检查落到文件里的内容，再继续。', `用 cat 读取 ${file}。`, `cat ${file}`], `cat ${file}`);
const mutation = (text, hint) => ({ text, action: 'mutate', check: c => c.mutated, hints: ['改变输入，不会自动执行命令。', hint] });
const countRecords = c => ran(c, 'grep') && ran(c, 'wc') && Number(c.result.stdout.trim()) === c.state.files['run.log'].split('\n').filter(line => line.includes(' ERROR ')).length;

export const lessons = {
  'args-copy': { next: '星号变成了三个名字', steps: [target('args-copy'), inspect('copy.txt')] },
  'args-glob': { next: '文件名放进变量', steps: [
    step('让 printf 收到当前目录的 txt 文件名，比较展开后的参数。', checked('args-glob'), scenes['args-glob'].hints, scenes['args-glob'].hints.at(-1)),
    mutation('加入 extra.txt。先预测：重跑原命令，参数会怎样改变？', '点击“加入 extra.txt”。'),
    step('重跑原命令，找出多出来的那张参数纸条。', checked('args-glob'), ['旧纸条还没有更新。', '按 ↑ 找回刚才的命令，再按回车。', "printf '<%s>\\n' *.txt"], "printf '<%s>\\n' *.txt"),
  ] },
  'args-variable': { next: '这次，偏偏要把星号', steps: [target('args-variable'),
    step('改用单引号读一次：cat 收到的还是文件名吗？', c => ran(c, 'cat', t => t.argv[1] === '$file' && t.status !== 0), ['比较变量的值与参数纸条。', '单引号会保留美元符号与变量名。', "cat '$file'"], "cat '$file'"),
    step('再用变量读出会议记录，把参数边界留住。', checked('args-variable'), scenes['args-variable'].hints, 'cat "$file"'),
  ] },
  'args-find': { next: '离开纸条观察窗', steps: [target('args-find'), inspect('资料/deep.txt')] },
  'streams-error': { next: '一条命令，可以同时', steps: [target('streams-error'), inspect('errors.txt')] },
  'streams-separate': { next: '管道给出了零行', steps: [target('streams-separate'), inspect('result.txt'), inspect('errors.txt')] },
  'streams-pipeline': { next: '没有匹配', steps: [
    step('先开启 pipefail。数据还没重算，看看哪个设置改变了。', c => c.state.pipefail && ran(c, 'set'), ['先改设置，再重新执行管道。', '设置影响当前 shell。', 'set -o pipefail'], 'set -o pipefail'),
    step('重跑读取与计数：行数不变，整条管道的状态是多少？', checked('streams-pipeline'), ['逐段看 cat 与 wc 的状态。', '重跑最初那条管道。', 'cat missing.txt | wc -l'], 'cat missing.txt | wc -l'),
    step('立刻用 $? 读出管道状态。', c => ran(c, 'echo', t => t.argv[1] === '1') && c.result.text.includes('$?'), ['它保存上一条命令的退出状态。', '先不要执行其他命令。', 'echo $?'], 'echo $?'),
  ] },
  'streams-condition': { next: '留一份能核对', steps: [target('streams-condition'),
    step('把检索词换成 DONE；这次有匹配，右侧的打印还会执行吗？', c => ran(c, 'grep', t => t.argv.includes('DONE') && t.status === 0) && c.result.traces.some(t => t.skipped), ['保留 ||，只换掉检索词。', 'DONE 存在于笔记里。', "grep -F DONE notes.txt || printf '没有待办\\n'"], "grep -F DONE notes.txt || printf '没有待办\\n'"),
  ] },
  'logs-filter': { next: '只取能回答问题', steps: [target('logs-filter'),
    step('保留错误筛选，再数一数收到多少条记录。', countRecords, ['先筛行，最后才数行。', '在检索结果后接 wc -l。', "grep -F ' ERROR ' run.log | wc -l"], "grep -F ' ERROR ' run.log | wc -l"),
  ] },
  'logs-column': { next: '重复的名字', steps: [target('logs-column'),
    step('数一数模块名的行数，确认取列没有丢掉记录。', c => countRecords(c) && ran(c, 'cut'), ['每条错误应留下一个模块名。', '在 cut 后接 wc -l。', `${PIPE} | wc -l`], `${PIPE} | wc -l`),
  ] },
  'logs-count': { next: '次数最多', steps: [target('logs-count'),
    step('点上面的 sort，对照排序前后，找出三组相邻重复行。', c => c.trace?.argv?.[0] === 'sort' && c.trace.stdout === 'mesh\nsensor\nsensor\nsensor\nsolver\nsolver\n', ['同一条管道里的中间结果也能检查。', '点击管道总览中的 sort。']),
    step('再点 uniq -c，核对三项次数加起来仍是六。', c => c.trace?.argv?.[0] === 'uniq' && c.trace.stdout.trim().split('\n').map(line => line.trim()).join('|') === '1 mesh|3 sensor|2 solver', ['比较六行模块名怎样合成三项计数。', '点击管道总览中的 uniq -c。']),
  ] },
  'logs-report': { next: '带走日志', steps: [
    step('把次数最多的两项写进 summary.txt，先留下这一次的结果。', checked('logs-report'), scenes['logs-report'].hints, scenes['logs-report'].hints.at(-1)),
    inspect('summary.txt'),
    mutation('加入三条 mesh 错误。先预测新的前两名，再看旧摘要有没有变化。', '点击“加入三条 mesh 错误”。'),
    step('重跑整条管道，更新摘要；这次前两项应是 mesh 与 sensor。', checked('logs-report'), ['旧摘要仍是之前的结果。', '按 ↑ 找回生成摘要的命令。', `${REPORT} > summary.txt`], `${REPORT} > summary.txt`),
  ] },
};
