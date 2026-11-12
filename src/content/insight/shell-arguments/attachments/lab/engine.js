// Deliberately bounded Bash model for the three command-line articles.
// Text is never evaluated by JavaScript or sent to an operating-system shell.
export const linesOf = text => text === '' ? [] : text.replace(/\n$/, '').split('\n');
const pathOf = text => text.replace(/^\.\//, '').replace(/\/$/, '');
class ShellError extends Error { constructor(message, status = 2) { super(message); this.status = status; } }
const unsupported = text => { throw new ShellError(`练习终端未实现：${text}。请使用正文中的语法。`); };

export function createState(files = {}) {
  return { files: { ...files }, vars: {}, status: 0, pipefail: false };
}

// Keep quote provenance until expansion: quoted '*' must remain an ordinary character.
function tokenize(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) { i++; continue; }
    if (text[i] === '#') break;
    const operator = text.slice(i).match(/^(2>&1|2>>|2>|>>|&&|\|\||[>|;])/);
    if (operator) { tokens.push({ op: operator[0] }); i += operator[0].length; continue; }
    const start = i, atoms = []; let segment = 0;
    let quoted = false;
    while (i < text.length && !/\s/.test(text[i]) && !'>|;'.includes(text[i]) && !text.startsWith('&&', i)) {
      const ch = text[i++];
      if ('<()&`'.includes(ch)) unsupported(ch);
      if (ch === '\\') {
        if (i >= text.length) throw new ShellError('反斜杠后还需要一个字符。');
        atoms.push({ ch: text[i++], q: true, segment: ++segment }); segment++;
      } else if (ch === "'" || ch === '"') {
        quoted = true; segment++;
        let closed = false;
        while (i < text.length) {
          const inner = text[i++];
          if (inner === ch) { closed = true; break; }
          if (ch === '"' && inner === '`') unsupported('命令替换');
          if (ch === '"' && inner === '\\' && ['$', '`', '"', '\\'].includes(text[i])) {
            atoms.push({ ch: text[i++], q: true, segment: ++segment }); segment++;
          } else atoms.push({ ch: inner, q: ch === "'" ? true : 'double', segment });
        }
        if (!closed) throw new ShellError('引号没有配对，请补上另一半。');
        segment++;
      } else atoms.push({ ch, q: false, segment });
    }
    tokens.push({ atoms, quoted, raw: text.slice(start, i) });
  }
  return tokens;
}

function directories(state) {
  const dirs = new Set();
  for (const name of Object.keys(state.files)) {
    const parts = name.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  return dirs;
}
const escapeRegex = char => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function globRegex(atoms) {
  return new RegExp('^' + atoms.map(a => !a.q && a.ch === '*' ? '[^/]*' : !a.q && a.ch === '?' ? '[^/]' : escapeRegex(a.ch)).join('') + '$');
}

export function expandWord(word, state, assignment = false) {
  const expanded = [];
  for (let i = 0; i < word.atoms.length; i++) {
    const atom = word.atoms[i];
    if (atom.ch !== '$' || atom.q === true) { expanded.push(atom); continue; }
    const following = [];
    for (let j = i + 1; j < word.atoms.length && word.atoms[j].segment === atom.segment; j++) following.push(word.atoms[j].ch);
    const rest = following.join('');
    if (rest.startsWith('(')) unsupported('命令替换或算术展开');
    const match = rest.match(/^(\?|[A-Za-z_][A-Za-z0-9_]*|\{[A-Za-z_][A-Za-z0-9_]*\})/);
    if (!match) { expanded.push(atom); continue; }
    const name = match[0].replace(/[{}]/g, '');
    const value = name === '?' ? String(state.status) : state.vars[name] ?? '';
    for (const ch of value) expanded.push({ ch, q: atom.q, split: !atom.q });
    i += match[0].length;
  }
  if (assignment) return [expanded.map(a => a.ch).join('')];
  const fields = []; let current = [];
  for (const atom of expanded) {
    if (atom.split && /[ \t\n]/.test(atom.ch)) {
      if (current.length) { fields.push(current); current = []; }
    } else current.push(atom);
  }
  if (current.length || (!fields.length && word.quoted)) fields.push(current);
  const candidates = [...Object.keys(state.files), ...directories(state)].sort();
  return fields.flatMap(atoms => {
    const literal = atoms.map(a => a.ch).join('');
    if (!atoms.some(a => !a.q && '*?'.includes(a.ch))) return [literal];
    const pattern = globRegex(atoms);
    const hits = candidates.filter(name => pattern.test(name) && name.split('/').every((part, i) => !part.startsWith('.') || literal.split('/')[i]?.startsWith('.')));
    return hits.length ? hits : [literal]; // Bash default: an unmatched glob is kept literal.
  });
}

function parse(text) {
  const tokens = tokenize(text), groups = [];
  let group = { after: null, commands: [] }, command = { words: [], redirects: [] };
  const finishCommand = () => {
    if (!command.words.length && !command.redirects.length) throw new ShellError('连接符前后需要完整命令。');
    group.commands.push(command); command = { words: [], redirects: [] };
  };
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token.op) command.words.push(token);
    else if (['>', '>>', '2>', '2>>', '2>&1'].includes(token.op)) {
      const target = token.op === '2>&1' ? null : tokens[++i];
      if (token.op !== '2>&1' && (!target || target.op)) throw new ShellError('重定向后需要一个文件名。');
      command.redirects.push({ op: token.op, target });
    } else {
      finishCommand();
      if (token.op !== '|') { groups.push(group); group = { after: token.op, commands: [] }; }
    }
  }
  if (command.words.length || command.redirects.length) { finishCommand(); groups.push(group); }
  else if (tokens.length && tokens.at(-1).op !== ';') throw new ShellError('命令没有写完。');
  return groups;
}

function execute(argv, input, state) {
  const [name, ...args] = argv;
  let stdout = '', stderr = '', status = 0;
  const error = (text, code = 1) => { stderr += `${text}\n`; status = code; };
  const read = paths => {
    if (!paths.length) return input;
    let text = '';
    for (const path of paths) {
      const key = pathOf(path);
      if (Object.hasOwn(state.files, key)) text += state.files[key];
      else error(`${name}: ${path}: No such file or directory`, name === 'grep' ? 2 : 1);
    }
    return text;
  };
  const rejectOptions = values => { if (values.some(a => a.startsWith('-'))) unsupported(`${name} 的这个选项`); };
  switch (name) {
    case undefined: break;
    case 'cat': rejectOptions(args); stdout = read(args); break;
    case 'cp': {
      if (args.length < 2) { error('cp: missing file operand'); break; }
      const destination = pathOf(args.at(-1)), sources = args.slice(0, -1);
      if (sources.length > 1 && !directories(state).has(destination)) { error(`cp: target '${args.at(-1)}': Not a directory`); break; }
      for (const source of sources) {
        const key = pathOf(source);
        if (!Object.hasOwn(state.files, key)) error(`cp: cannot stat '${source}': No such file or directory`);
        else {
          const target = directories(state).has(destination) ? `${destination}/${key.split('/').at(-1)}` : destination;
          if (target === key) error(`cp: '${source}' and '${target}' are the same file`);
          else state.files[target] = state.files[key];
        }
      }
      break;
    }
    case 'printf': {
      const [format = '', ...values] = args;
      if (/%(?!s|%)/.test(format) || /\\(?!n|t|\\)/.test(format)) unsupported('printf 的这个格式');
      const decode = s => s.replace(/\\(n|t|\\)/g, (_, ch) => ({ n: '\n', t: '\t', '\\': '\\' }[ch]));
      if (!format.includes('%s')) stdout = decode(format.replace(/%%/g, '%'));
      else {
        let index = 0;
        do { stdout += decode(format.replace(/%%|%s/g, token => token === '%%' ? '%' : values[index++] ?? '')); } while (index < values.length);
      }
      break;
    }
    case 'echo': rejectOptions(args); stdout = args.join(' ') + '\n'; break;
    case 'find': {
      if (args.length !== 3 || args[0] !== '.' || args[1] !== '-name') { error('find: 请使用 find . -name "模式"；-name 后只能有一个模式。'); break; }
      const regex = globRegex([...args[2]].map(ch => ({ ch, q: false })));
      stdout = [...directories(state), ...Object.keys(state.files)].filter(path => regex.test(path.split('/').at(-1))).sort().map(path => `./${path}\n`).join('');
      break;
    }
    case 'grep': {
      let fixed = false, numbered = false, i = 0;
      while (args[i]?.startsWith('-')) {
        if (args[i] === '--') { i++; break; }
        if (!/^-[Fn]+$/.test(args[i])) unsupported('grep 的这个选项');
        fixed ||= args[i].includes('F'); numbered ||= args[i].includes('n'); i++;
      }
      const pattern = args[i++];
      if (pattern === undefined) { error('grep: missing pattern', 2); break; }
      if (!fixed && /[.*+?^${}()|[\]\\]/.test(pattern)) unsupported('正则表达式；字面检索请加 -F');
      const paths = args.slice(i), sources = paths.length ? paths : [null];
      let found = false;
      for (const path of sources) {
        const content = path === null ? input : read([path]);
        linesOf(content).forEach((line, index) => {
          if (line.includes(pattern)) { stdout += `${paths.length > 1 ? path + ':' : ''}${numbered ? index + 1 + ':' : ''}${line}\n`; found = true; }
        });
      }
      if (!status && !found) status = 1;
      break;
    }
    case 'wc': {
      if (args[0] !== '-l' || args.length > 2) unsupported('这里只支持 wc -l 和 wc -l 文件');
      const text = read(args.slice(1));
      stdout = `${(text.match(/\n/g) ?? []).length}${args[1] ? ' ' + args[1] : ''}\n`;
      break;
    }
    case 'cut': {
      if (args[0] !== '-d' || args[2] !== '-f' || args[1]?.length !== 1 || !/^[1-9]\d*$/.test(args[3] ?? '')) unsupported('这里只支持 cut -d "单字符" -f 列号');
      stdout = linesOf(read(args.slice(4))).map(line => line.includes(args[1]) ? line.split(args[1])[Number(args[3]) - 1] ?? '' : line).map(line => line + '\n').join('');
      break;
    }
    case 'sort': {
      let numeric = false, reverse = false, i = 0;
      while (args[i]?.startsWith('-')) {
        if (!/^-[nr]+$/.test(args[i])) unsupported('sort 的这个选项');
        numeric ||= args[i].includes('n'); reverse ||= args[i].includes('r'); i++;
      }
      stdout = linesOf(read(args.slice(i))).sort((a, b) => {
        const cmp = (numeric ? (parseFloat(a) || 0) - (parseFloat(b) || 0) : 0) || (a < b ? -1 : a > b ? 1 : 0);
        return reverse ? -cmp : cmp;
      }).map(line => line + '\n').join('');
      break;
    }
    case 'uniq': {
      const count = args[0] === '-c', paths = count ? args.slice(1) : args;
      rejectOptions(paths);
      const runs = [];
      for (const line of linesOf(read(paths))) {
        if (runs.at(-1)?.line === line) runs.at(-1).count++;
        else runs.push({ line, count: 1 });
      }
      stdout = runs.map(run => `${count ? String(run.count).padStart(7) + ' ' : ''}${run.line}\n`).join('');
      break;
    }
    case 'head': {
      if (args[0] !== '-n' || !/^\d+$/.test(args[1] ?? '')) unsupported('这里只支持 head -n 行数');
      const content = read(args.slice(2));
      stdout = (content.match(/[^\n]*\n|[^\n]+$/g) ?? []).slice(0, Number(args[1])).join('');
      break;
    }
    case 'set': {
      if (args.length !== 2 || !['-o', '+o'].includes(args[0]) || args[1] !== 'pipefail') unsupported('这里只支持 set -o pipefail 和 set +o pipefail');
      state.pipefail = args[0] === '-o'; break;
    }
    default: error(`${name}: command not found（输入 help 查看本练习支持的命令）`, 127);
  }
  return { stdout, stderr, status };
}

export function run(state, text) {
  const result = { stdout: '', stderr: '', status: state.status, traces: [], text };
  try {
    const groups = parse(text);
    for (const group of groups) {
      if ((group.after === '&&' && state.status !== 0) || (group.after === '||' && state.status === 0)) {
        result.traces.push({ skipped: true, label: group.commands.map(c => c.words.map(w => w.raw).join(' ')).join(' | ') });
        continue;
      }
      let input = '', codes = [];
      for (let index = 0; index < group.commands.length; index++) {
        const command = group.commands[index], inPipeline = group.commands.length > 1;
        // Each pipeline command has its own shell environment, as in default Bash.
        const environment = inPipeline ? { ...state, vars: { ...state.vars } } : state;
        let first = 0;
        while (command.words[first] && /^[A-Za-z_][A-Za-z0-9_]*=/.test(command.words[first].raw)) {
          const value = expandWord(command.words[first], environment, true)[0], equal = value.indexOf('=');
          if (command.words.length > first + 1) unsupported('命令前的临时变量赋值；请把赋值单独写一行');
          environment.vars[value.slice(0, equal)] = value.slice(equal + 1); first++;
        }
        const argv = command.words.slice(first).flatMap(word => expandWord(word, environment));
        const normal = { kind: index < group.commands.length - 1 ? 'pipe' : 'stdout' };
        const destinations = { 1: normal, 2: { kind: 'stderr' } };
        for (const redirect of command.redirects) {
          if (redirect.op === '2>&1') { destinations[2] = destinations[1]; continue; }
          const targets = expandWord(redirect.target, environment);
          if (targets.length !== 1) throw new ShellError('bash: ambiguous redirect（目标必须是一个文件名）', 1);
          const path = pathOf(targets[0]);
          if (!path || directories(state).has(path)) throw new ShellError(`bash: ${targets[0]}: 目标不是普通文件`, 1);
          if (!redirect.op.endsWith('>>') || !Object.hasOwn(state.files, path)) state.files[path] = '';
          destinations[redirect.op.startsWith('2') ? 2 : 1] = { kind: 'file', path };
        }
        const filesBefore = { ...state.files };
        const output = execute(argv, input, environment);
        let nextInput = '';
        const deliver = (value, destination) => {
          if (destination.kind === 'file') state.files[destination.path] += value;
          else if (destination.kind === 'pipe') nextInput += value;
          else result[destination.kind] += value;
        };
        deliver(output.stdout, destinations[1]); deliver(output.stderr, destinations[2]);
        result.traces.push({ argv, input, filesBefore, ...output, destinations, label: command.words.map(w => w.raw).join(' ') || '变量赋值' });
        codes.push(output.status); input = nextInput;
      }
      state.status = state.pipefail ? codes.findLast(code => code !== 0) ?? 0 : codes.at(-1) ?? 0;
      result.status = state.status;
    }
  } catch (error) {
    if (!(error instanceof ShellError)) throw error;
    result.stderr += error.message + '\n'; result.status = state.status = error.status;
  }
  return result;
}

// Reuse the same quote/argument semantics in the later, bounded teaching models.
export { parse as parseLine, execute as executeProgram };
