import { parseLine, expandWord, executeProgram, createState, run as runCore } from '../../../shell-arguments/attachments/lab/engine.js';
import { LOG } from '../../../shell-arguments/attachments/lab/scenes.js';
import { programs } from './programs.js';

const success = (stdout = '', status = 0, extra = {}) => ({ stdout, stderr: '', status, traces: [], ...extra });
const failure = (message, status = 2) => ({ ...success('', status), stderr: message + '\n' });
const pathOf = name => name.replace(/^\.\//, '').replace(/\/$/, '');
const exportedValues = state => Object.fromEntries([...state.exported].filter(name => Object.hasOwn(state.vars, name)).map(name => [name, state.vars[name]]));

export function createJobs() {
  return { kind: 'jobs', vars: {}, status: 0, jobs: [], nextPID: 101, nextJob: 1, foreground: null, lastPID: '', clock: 0, files: {} };
}
export function actJobs(state, action) {
  const job = state.jobs.find(item => item.pid === state.foreground);
  if (action === 'interrupt' || action === 'suspend') {
    if (!job || job.state !== 'running') return failure('当前没有运行中的前台作业。', 1);
    if (action === 'interrupt') { job.state = 'ended'; job.code = 130; state.status = 130; }
    else { job.state = 'stopped'; state.status = 148; }
    job.place = 'background'; state.foreground = null;
    return success(action === 'suspend' ? `[${job.id}]+ Stopped  ${job.command}\n` : '', state.status, { action });
  }
  if (action === 'advance') {
    state.clock += 10;
    for (const item of state.jobs) if (item.state !== 'ended') {
      item.remaining = Math.max(0, item.deadline - state.clock);
      if (!item.remaining && item.state === 'running') {
        item.state = 'ended'; item.code = 0;
        if (state.foreground === item.pid) { state.foreground = null; state.status = 0; }
      }
    }
    return success('', state.status, { action });
  }
  return failure('未知的练习操作。');
}
export function runJobs(state, line) {
  if (state.foreground !== null) return failure('前台程序仍在运行；先中断、暂停，或推进模拟时间。');
  if (line.trim() === 'pid=$!') { state.vars.pid = state.lastPID; state.status = 0; return success('', 0, { assignment: 'pid' }); }
  const background = /&\s*$/.test(line) && !/&&\s*$/.test(line);
  const source = background ? line.replace(/&\s*$/, '') : line;
  let groups;
  try { groups = parseLine(source); } catch (error) { return failure(error.message, error.status ?? 2); }
  const result = success();
  for (const group of groups) {
    if (group.commands.length !== 1 || group.commands[0].redirects.length) return failure('这一课不模拟管道或重定向，请只操作当前作业。');
    if ((group.after === '&&' && state.status !== 0) || (group.after === '||' && state.status === 0)) continue;
    const argv = group.commands[0].words.flatMap(word => expandWord(word, state));
    const [name, ...args] = argv;
    let output = success();
    if (name === 'sleep') {
      if (args.length !== 1 || !/^\d+$/.test(args[0]) || Number(args[0]) > 120 || Number(args[0]) < 1) output = failure('练习里使用 sleep 1–120（整数秒）。');
      else {
        const job = { id: state.nextJob++, pid: state.nextPID++, command: `sleep ${args[0]}`, state: 'running', place: background ? 'background' : 'foreground', remaining: Number(args[0]), deadline: state.clock + Number(args[0]), code: null };
        state.jobs.push(job);
        if (background) { state.lastPID = String(job.pid); output.stdout = `[${job.id}] ${job.pid}\n`; }
        else state.foreground = job.pid;
      }
    } else if (background) output = failure('这一课只为 sleep 模拟后台执行。');
    else if (name === 'jobs') {
      if (args.length && (args.length !== 1 || args[0] !== '-l')) output = failure('这里只支持 jobs 和 jobs -l。');
      else output.stdout = state.jobs.filter(job => job.state !== 'ended').map(job => `[${job.id}]+ ${args[0] ? job.pid + ' ' : ''}${job.state === 'stopped' ? 'Stopped' : 'Running'}  ${job.command}\n`).join('');
    } else if (['bg', 'fg', 'kill', 'wait'].includes(name)) {
      const target = args[0];
      const item = target?.startsWith('%') ? state.jobs.find(j => String(j.id) === target.slice(1)) : state.jobs.find(j => String(j.pid) === target);
      if (args.length !== 1 || !item || (name !== 'wait' && item.state === 'ended')) output = failure(`${name}: ${target ?? ''}: no such job or child`, 1);
      else if (name === 'bg') { item.state = item.remaining ? 'running' : 'ended'; item.place = 'background'; if (!item.remaining) item.code = 0; output.stdout = `[${item.id}]+ ${item.command} &\n`; }
      else if (name === 'fg') { item.state = item.remaining ? 'running' : 'ended'; item.place = 'foreground'; if (item.remaining) state.foreground = item.pid; else item.code = 0; output.stdout = item.command + '\n'; }
      else if (name === 'kill') { item.state = 'ended'; item.code = 143; item.place = 'background'; }
      else if (item.state !== 'ended') output = failure('练习中的 wait 只核对已结束的子进程；先让它结束。');
      else output.status = item.code;
    } else if (name === 'pwd') output.stdout = '/home/kai/cli-jobs-play\n';
    else if (['printf', 'echo'].includes(name)) output = executeProgram(argv, '', createState());
    else output = failure(`${name}: 练习未实现这个命令。`, 127);
    state.status = output.status; result.status = output.status; result.stdout += output.stdout; result.stderr += output.stderr;
    result.traces.push({ argv, status: output.status, stdout: output.stdout });
    if (state.foreground !== null) break;
  }
  return result;
}

export function createEnvironment({ greeting } = {}) {
  const vars = { PATH: '/usr/local/bin:/usr/bin', ...(greeting !== undefined ? { GREETING: greeting } : {}) };
  return { kind: 'environment', vars, exported: new Set(Object.keys(vars)), initial: { ...vars }, status: 0, child: null, files: {}, windowName: 'A', previousWindow: null, lookup: null };
}
const commands = { '/usr/local/bin/report': 'report 2.0\n', '/usr/bin/report': 'report 1.0\n' };
function resolved(state, name) { return (state.vars.PATH ?? '').split(':').map(directory => directory + '/' + name).filter(candidate => Object.hasOwn(commands, candidate)); }
export function actEnvironment(state, action) {
  if (action !== 'new-window') return failure('未知操作。');
  state.previousWindow = { name: state.windowName, vars: { ...state.vars } };
  state.windowName = 'B'; state.vars = { ...state.initial }; state.exported = new Set(Object.keys(state.vars)); state.status = 0; state.child = null;
  return success('', 0, { action });
}
export function runEnvironment(state, line) {
  let groups;
  try { groups = parseLine(line); } catch (error) { return failure(error.message, error.status ?? 2); }
  const result = success();
  for (const group of groups) {
    const command = group.commands[0];
    if (group.commands.length !== 1 || command.redirects.length) return failure('环境练习只实现单条命令、变量赋值与分号串联。');
    if ((group.after === '&&' && state.status !== 0) || (group.after === '||' && state.status === 0)) continue;
    const temporary = {}; let first = 0;
    while (command.words[first] && /^[A-Za-z_][A-Za-z0-9_]*=/.test(command.words[first].raw)) {
      const value = expandWord(command.words[first++], state, true)[0], separator = value.indexOf('=');
      temporary[value.slice(0, separator)] = value.slice(separator + 1);
    }
    const argv = command.words.slice(first).flatMap(word => expandWord(word, state)), [name, ...args] = argv;
    let output = success();
    if (!name) Object.assign(state.vars, temporary);
    else if (['type', 'command', 'export', 'unset', '.', 'source'].includes(name) && Object.keys(temporary).length) output = failure('本篇只为外部示例程序模拟命令前的临时赋值。');
    else if (name === 'export') {
      if (!args.length) output.stdout = [...state.exported].sort().map(key => `declare -x ${key}${Object.hasOwn(state.vars, key) ? '=' + JSON.stringify(state.vars[key]) : ''}\n`).join('');
      for (const word of command.words.slice(first + 1)) {
        const value = expandWord(word, state, true)[0], separator = value.indexOf('=');
        const key = separator < 0 ? value : value.slice(0, separator);
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) { output = failure('export: 无效的变量名。', 1); break; }
        if (separator >= 0) state.vars[key] = value.slice(separator + 1);
        state.exported.add(key);
      }
    } else if (name === 'unset') { for (const key of args) { delete state.vars[key]; state.exported.delete(key); } }
    else if (name === '.' || name === 'source') {
      if (args.length !== 1 || pathOf(args[0]) !== 'set-env.sh') output = failure('本篇只提供 . ./set-env.sh。', 1);
      else { state.vars.GREETING = 'from-script'; state.exported.add('GREETING'); }
    } else if (name === 'type' || name === 'command') {
      const all = name === 'type' && args[0] === '-a';
      if (!((all || (name === 'command' && args[0] === '-v')) && args.length === 2)) output = failure('用 type -a report 或 command -v report。');
      else {
        const hits = resolved(state, args[1]); state.lookup = { name: args[1], hits, selected: hits[0] ?? null };
        if (!hits.length) output.status = 1;
        else output.stdout = all ? hits.map(hit => `${args[1]} is ${hit}\n`).join('') : hits[0] + '\n';
      }
    } else if (name === 'report' || Object.hasOwn(commands, name)) {
      const env = { ...exportedValues(state), ...temporary }, choices = resolved({ vars: env }, name), target = Object.hasOwn(commands, name) ? name : choices[0];
      state.lookup = { name, hits: choices, selected: target ?? null };
      if (!target) output = failure(`${name}: command not found`, 127);
      else if (args.length !== 1 || args[0] !== '--version') output = failure('示例 report 只实现 --version。');
      else { output.stdout = commands[target]; state.child = { program: target, vars: env }; }
    } else if (pathOf(name) === 'show-env.sh' || (name === 'bash' && args[0] === 'set-env.sh')) {
      const env = { ...exportedValues(state), ...temporary };
      if (name === 'bash') env.GREETING = 'from-script';
      else output.stdout = `GREETING=${env.GREETING ?? '未传入'}\n`;
      state.child = { program: name === 'bash' ? 'bash set-env.sh' : name, vars: env };
    } else if (['printf', 'echo'].includes(name)) output = executeProgram(argv, '', createState());
    else output = failure(`${name}: 练习未实现这个命令。`, 127);
    state.status = output.status; result.status = output.status; result.stdout += output.stdout; result.stderr += output.stderr;
    result.traces.push({ argv, status: output.status, stdout: output.stdout });
  }
  return result;
}

const SECOND_LOG = '2026-10-01 10:00:00 ERROR mesh invalid\n2026-10-01 10:00:01 INFO sensor ready\n2026-10-01 10:00:02 ERROR mesh invalid\n';
export function createScripts() {
  return { kind: 'scripts', vars: {}, status: 0, files: { 'run.log': LOG, 'data/run two.log': SECOND_LOG, 'empty.log': '', 'out/summary.txt': '旧摘要\n' }, directories: new Set(['data', 'out']), call: null, program: 'basic.sh' };
}
function report(state, args) {
  const trace = [], observe = (name, value, status = 0) => trace.push({ name, value, status });
  const reject = (message, status) => ({ ...failure(message, status), observations: [...trace, { name: '停止', value: message, status }] });
  observe('参数', args.join(' | '));
  if (args.length !== 2) return reject('用法: bash report.sh 日志文件 输出目录', 2);
  const [input, directory] = args.map(pathOf), target = directory + '/summary.txt';
  if (!Object.hasOwn(state.files, input)) return reject(`无法读取: ${args[0]}`, 1);
  if (!state.directories.has(directory)) return reject(`输出目录不存在: ${args[1]}`, 1);
  if (input === target) return reject('输入日志与摘要是同一文件。', 1);
  observe('输入检查', input);
  const child = createState(state.files);
  const filtered = runCore(child, `grep -F ' ERROR ' ${JSON.stringify(input)}`);
  observe('检索', filtered.stdout, filtered.status);
  if (filtered.status > 1) return reject('检索出错，未写入摘要。', 1);
  let summary = '';
  if (filtered.stdout) {
    child.files['matched.rows'] = filtered.stdout;
    const counted = runCore(child, "cat matched.rows | cut -d ' ' -f 4 | sort | uniq -c | sort -nr");
    summary = counted.stdout; observe('合并计数', summary);
  }
  state.files[target] = summary; observe('覆盖写入', target);
  return success(`写入 ${target}\n`, 0, { observations: trace });
}
export function runScripts(state, line) {
  let groups;
  try { groups = parseLine(line); } catch (error) { return failure(error.message, error.status ?? 2); }
  const result = success();
  for (const group of groups) {
    if (group.commands.length !== 1 || group.commands[0].redirects.length) return failure('脚本练习使用给定版本与单条调用，不模拟任意 Bash 源码。');
    if ((group.after === '&&' && state.status !== 0) || (group.after === '||' && state.status === 0)) continue;
    const argv = group.commands[0].words.flatMap(word => expandWord(word, state)), [name, ...args] = argv;
    let output;
    if (name === 'bash' && Object.hasOwn(programs, pathOf(args[0] ?? ''))) {
      const program = pathOf(args[0]), parameters = args.slice(1); state.program = program;
      state.call = { program, parameters, variables: { '#': String(parameters.length), '1': parameters[0] ?? '', '2': parameters[1] ?? '' }, observations: [] };
      if (program === 'report.sh') output = report(state, parameters);
      else if (program === 'checked.sh' && parameters.length !== 1) output = failure('用法: bash checked.sh 日志文件', 2);
      else if (program === 'checked.sh' && !Object.hasOwn(state.files, pathOf(parameters[0]))) output = failure(`无法读取: ${parameters[0]}`, 1);
      else {
        const input = program === 'basic.sh' ? 'run.log' : parameters[0] ?? '';
        output = runCore(createState(state.files), `grep -F ' ERROR ' ${JSON.stringify(input)} | wc -l`);
        output.observations = [{ name: '收到参数', value: parameters.join(' | '), status: 0 }, { name: '读取与检索', value: input, status: output.traces[0]?.status ?? output.status }, { name: '计数', value: output.stdout.trim(), status: output.status }];
      }
      state.call.observations = output.observations ?? [{ name: '输入检查', value: output.stderr, status: output.status }];
    } else if (['cat', 'printf', 'echo'].includes(name)) output = executeProgram(argv, '', { files: state.files });
    else output = failure(`${name}: 练习只运行文中提供的脚本版本。`, 127);
    state.status = output.status; result.status = output.status; result.stdout += output.stdout; result.stderr += output.stderr;
    result.traces.push({ argv, status: output.status, stdout: output.stdout });
  }
  return result;
}
