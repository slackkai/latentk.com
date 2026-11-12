export const LOG = `2026-10-01 09:00:00 INFO solver start
2026-10-01 09:00:01 ERROR sensor timeout
2026-10-01 09:00:02 INFO sensor retry
2026-10-01 09:00:03 ERROR solver diverged
2026-10-01 09:00:04 WARN mesh coarse
2026-10-01 09:00:05 ERROR sensor timeout
2026-10-01 09:00:06 INFO solver restart
2026-10-01 09:00:07 ERROR mesh invalid
2026-10-01 09:00:08 ERROR solver diverged
2026-10-01 09:00:09 INFO sensor ready
2026-10-01 09:00:10 ERROR sensor timeout
2026-10-01 09:00:11 INFO solver done
`;
const argsFiles = { 'notes.txt': '一条普通记录\n', 'meeting notes.txt': '周五讨论实验结果\n', 'draft.txt': '先留草稿\n', 'readme.md': '这不是 txt 文件\n', '资料/deep.txt': '子目录里也有一份记录\n' };
const streamFiles = { 'notes.txt': 'DONE 整理记录\nDONE 留下副本\n' };
export const PIPE = "grep -F ' ERROR ' run.log | cut -d ' ' -f 4";
export const REPORT = `${PIPE} | sort | uniq -c | sort -nr | head -n 2`;
const trace = result => result.traces.filter(t => !t.skipped).at(-1);
const modules = state => state.files['run.log'].trim().split('\n').filter(line => line.includes(' ERROR ')).map(line => line.split(' ')[3]);
const hasCommands = (result, names) => names.every(name => result.traces.some(t => t.argv?.[0] === name));
const topTwo = state => {
  const counts = {};
  for (const name of modules(state)) counts[name] = (counts[name] ?? 0) + 1;
  return Object.entries(counts).sort(([a, x], [b, y]) => y - x || (a < b ? 1 : -1)).slice(0, 2).map(([name, count]) => `${String(count).padStart(7)} ${name}\n`).join('');
};

export const scenes = {
  'args-copy': {
    title: '同一个文件名，拆成了几张纸条？', mode: 'args', files: argsFiles,
    initial: ['cp meeting notes.txt copy.txt'], selected: 'meeting notes.txt',
    task: '把 meeting notes.txt 完整复制到 copy.txt；观察参数数量怎样改变。',
    hints: ['看程序收到的参数：meeting 和 notes.txt 现在分开了。', '给来源文件名加一对英文直引号。', 'cp "meeting notes.txt" copy.txt'],
    check: (state, result) => result.status === 0 && state.files['copy.txt'] === state.files['meeting notes.txt'] && trace(result)?.argv?.[0] === 'cp',
    done: '来源占一张纸条，目标占一张纸条。复制后的文件可以点开核对。',
  },
  'args-glob': {
    title: '星号交给了谁？', mode: 'args', files: argsFiles,
    initial: ["printf '<%s>\\n' '*.txt'"],
    task: '让 printf 逐个打印当前目录的 txt 文件名；再加入一个文件，原命令重跑一次。',
    hints: ['现在 printf 收到的是星号本身，还没有具体的文件名。', '保留格式字符串的引号，去掉 *.txt 外面的引号。', "printf '<%s>\\n' *.txt"],
    mutate: { label: '加入 extra.txt', apply: state => { state.files['extra.txt'] = '刚加入的文件\n'; } },
    check: (state, result) => trace(result)?.argv?.[0] === 'printf' && Object.keys(state.files).filter(n => !n.includes('/') && n.endsWith('.txt')).every(n => trace(result).argv.includes(n)),
    done: '每个匹配名称都是一个参数。加入 extra.txt 后，看看同一条命令会多收到哪张纸条。',
  },
  'args-variable': {
    title: '变量值还是那个值，参数却变了', mode: 'args', files: argsFiles,
    initial: ['file="meeting notes.txt"', 'cat $file'], showVars: true,
    task: '保留 file 的值，用这个变量读出会议记录；让路径只占一个参数。',
    hints: ['变量卡片里有完整的文件名，拆开发生在引用变量之后。', '用双引号包住 $file；单引号会把它变成四个普通字符加一个美元符号。', 'cat "$file"'],
    check: (state, result) => trace(result)?.argv?.[0] === 'cat' && trace(result).argv.length === 2 && result.stdout === state.files['meeting notes.txt'],
    done: '值没有改变。双引号让展开后的完整路径留在同一个参数里。',
  },
  'args-find': {
    title: '让 find 收到模式本身', mode: 'args', files: argsFiles,
    initial: ['find . -name *.txt'],
    task: '让 find 找到当前目录与子目录里的 txt 文件；-name 后应只有一个模式。',
    hints: ['未加引号时，shell 已把 *.txt 换成了当前目录的几个名字。', '这次需要保留星号，让 find 自己在遍历时匹配名字。', 'find . -name "*.txt"'],
    check: (_, result) => trace(result)?.argv?.[0] === 'find' && trace(result).argv[3] === '*.txt' && result.stdout.includes('./资料/deep.txt'),
    done: 'shell 留下了星号，find 才能把同一份条件带进子目录。',
  },
  'streams-error': {
    title: '报错为什么没进入 result.txt？', mode: 'streams', files: streamFiles,
    initial: ['cat missing.txt > result.txt'], selected: 'result.txt',
    task: '把 missing.txt 的报错存进 errors.txt。点开两份文件，比较内容。',
    hints: ['正常输出是空的；No such file 走的是另一条通道。', '给标准错误指定目标，用 2>。', 'cat missing.txt 2> errors.txt'],
    check: (state, result) => Boolean(state.files['errors.txt']?.includes('No such file')) && result.stderr === '' && trace(result)?.argv?.[0] === 'cat',
    done: '报错被保存了，但读取仍然失败：退出状态还是 1。',
  },
  'streams-separate': {
    title: '有用的记录与报错，各留一份', mode: 'streams', files: streamFiles,
    initial: ['cat notes.txt missing.txt > result.txt'], selected: 'result.txt',
    task: '一次读取两个文件，把正常内容放进 result.txt，报错放进 errors.txt。',
    hints: ['读取 notes.txt 已有结果，读取 missing.txt 同时产生了错误。', '一条命令可以同时接上 > 和 2>，分别指定目标。', 'cat notes.txt missing.txt > result.txt 2> errors.txt'],
    check: (state, result) => state.files['result.txt'] === state.files['notes.txt'] && Boolean(state.files['errors.txt']?.includes('No such file')) && result.stderr === '' && result.stdout === '' && trace(result)?.argv?.[0] === 'cat',
    done: '部分内容读出来了，整次操作仍有失败。文件内容与退出状态回答的是不同问题。',
  },
  'streams-pipeline': {
    title: '一个 0，能说明所有步骤都成功吗？', mode: 'streams', files: streamFiles, showPipefail: true,
    initial: ['cat missing.txt | wc -l'],
    task: '开启 pipefail 后，重新执行刚才的管道，比较整条管道的退出状态。',
    hints: ['cat 的状态是 1，wc 的状态是 0；默认整条管道采用最后一段的状态。', '先执行 set -o pipefail，再重跑 cat missing.txt | wc -l。', 'set -o pipefail; cat missing.txt | wc -l'],
    check: (state, result) => state.pipefail && hasCommands(result, ['cat', 'wc']) && result.status === 1 && result.stdout.trim() === '0',
    done: '行数仍是 0，管道状态现在是 1。pipefail 帮你暴露失败，不替你判断结果是否完整。',
  },
  'streams-condition': {
    title: '没有匹配，也是一条结果', mode: 'streams', files: streamFiles,
    initial: ["grep -F TODO notes.txt && printf '已找到\\n'"],
    task: '在没有 TODO 时打印“没有待办”；保留 grep 原本的检索条件。',
    hints: ['grep 状态 1 表示没有匹配。&& 右边因此被跳过了。', '|| 在前一步状态非零时执行右边。', "grep -F TODO notes.txt || printf '没有待办\\n'"],
    check: (_, result) => result.stdout === '没有待办\n' && result.traces.some(t => t.argv?.[0] === 'grep' && t.status === 1),
    done: '此处已知文件存在，所以可以解释为“没有匹配”。真实脚本还需要区分检索出错。',
  },
  'logs-filter': {
    title: '先留下错误记录', mode: 'pipeline', files: { 'run.log': LOG }, initial: ['cat run.log'],
    task: '只保留级别为 ERROR 的完整记录，先不做计数。',
    hints: ['每行的第三列是级别。目标是保留整行，不是先取其中一列。', '用固定字符串查找两侧带空格的 ERROR。', "grep -F ' ERROR ' run.log"],
    check: (state, result) => hasCommands(result, ['grep']) && result.stdout === state.files['run.log'].split('\n').filter(line => line.includes(' ERROR ')).map(line => line + '\n').join(''),
    done: '现在留下六条错误记录。问“来自哪个模块”之前，先核对有没有筛错行。',
  },
  'logs-column': {
    title: '把问题缩到一列', mode: 'pipeline', files: { 'run.log': LOG }, initial: ["grep -F ' ERROR ' run.log"],
    task: '从错误记录中只取模块名，保留原来的出现顺序。',
    hints: ['日期、时间、级别之后，第四列才是模块。', '这份日志用一个空格分列；用 cut -d 指定分隔符，再用 -f 取第四列。', PIPE],
    check: (state, result) => hasCommands(result, ['grep', 'cut']) && result.stdout === modules(state).map(name => name + '\n').join(''),
    done: '六条记录变成六个模块名。重复先保留，下一步再决定怎样统计。',
  },
  'logs-count': {
    title: '重复的模块，为什么没合到一起？', mode: 'pipeline', files: { 'run.log': LOG }, initial: [`${PIPE} | uniq -c`],
    task: '把每个模块的错误次数合并成一行，检查总数仍为六。',
    hints: ['相同模块被其他行隔开了，uniq 只合并相邻重复行。', '先排序让相同名称相邻，再交给 uniq -c。', `${PIPE} | sort | uniq -c`],
    check: (_, result) => hasCommands(result, ['sort', 'uniq']) && result.stdout.trim().split('\n').map(line => line.trim()).join('|') === '1 mesh|3 sensor|2 solver',
    done: 'sensor 3 次、solver 2 次、mesh 1 次；三项相加仍是六。',
  },
  'logs-report': {
    title: '留下前两名，再换一份输入', mode: 'pipeline', files: { 'run.log': LOG }, initial: [`${PIPE} | sort | uniq -c`],
    task: '按次数从多到少取前两项，写进 summary.txt。加入新错误后，重跑并核对结果。',
    hints: ['已有次数和名称；现在需要按数值排序，再取前两行。', '在 uniq -c 后接 sort -nr、head -n 2，最后写入新文件。', `${REPORT} > summary.txt`],
    mutate: { label: '加入三条 mesh 错误', apply: state => { state.files['run.log'] += '2026-10-01 09:00:12 ERROR mesh invalid\n2026-10-01 09:00:13 ERROR mesh invalid\n2026-10-01 09:00:14 ERROR mesh invalid\n'; } },
    check: (state, result) => state.files['summary.txt'] === topTwo(state) && hasCommands(result, ['grep', 'cut', 'uniq', 'head']),
    done: '摘要与当前日志相符。加入三条 mesh 错误后，旧摘要会过时；重新运行才能更新。',
  },
};
