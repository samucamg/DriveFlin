#!/usr/bin/env node
// DriveFlin Auto-Installer — instalador local Zero-Trust.
//
// Roda NO SEU computador. Nenhuma credencial sai daqui para a equipe ou terceiros:
// os valores vão direto para o KV do seu Worker na Cloudflare (arquivo temporário 0600, apagado em seguida)
// (valor pelo STDIN). O login é o navegador OFICIAL da Cloudflare.
//
// Uso: node driveflin-setup.mjs [--dry-run] [--dir <pasta>] [--lang pt|en] [--help]
// Sem dependências npm: só módulos nativos do Node.js (>= 18).

import { spawn } from 'node:child_process';
import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import os from 'node:os';
import crypto from 'node:crypto';

const VERSION = '1.0.0';
const MIN_NODE_MAJOR = 18;
const REPO_URL = 'https://github.com/samucamg/DriveFlin';
const TUTORIAL_URL = 'https://tutoria.br5.com.br/tutoriais';
const IS_WIN = process.platform === 'win32';

// ─── Argumentos ─────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const opts = { dryRun: false, help: false, dir: null, lang: 'pt', name: null, valuesFile: null };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--dry-run') opts.dryRun = true;
  else if (a === '--help' || a === '-h') opts.help = true;
  else if (a === '--dir') opts.dir = argv[++i];
  else if (a.startsWith('--dir=')) opts.dir = a.slice(6);
  else if (a === '--lang') opts.lang = argv[++i];
  else if (a.startsWith('--lang=')) opts.lang = a.slice(7);
  else if (a === '--name') opts.name = argv[++i];
  else if (a.startsWith('--name=')) opts.name = a.slice(7);
  else if (a === '--values-file') opts.valuesFile = argv[++i];
  else if (a.startsWith('--values-file=')) opts.valuesFile = a.slice(14);
  else {
    console.error(`Argumento desconhecido: ${a} (use --help)`);
    process.exit(2);
  }
}
if (opts.name !== null && !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(String(opts.name))) {
  console.error('--name: use letras minúsculas, números e "-" (ex.: meu-driveflin) / lowercase letters, digits and "-".');
  process.exit(2);
}
const LANG = opts.lang === 'en' ? 'en' : 'pt';
const DRY = opts.dryRun;
const T = (pt, en) => (LANG === 'en' ? en : pt);

// ─── Saída e erros ──────────────────────────────────────────────────────────
class Cancelled extends Error {}
class StepError extends Error {}

const log = (msg = '') => console.log(msg);
const warn = (msg) => console.warn(`⚠  ${msg}`);
let stepNo = 0;
function step(title) {
  stepNo += 1;
  console.log(`\n[${stepNo}] ${title}`);
}

function printHelp() {
  log(`DriveFlin Auto-Installer v${VERSION}`);
  log('');
  log(T(
    'Uso: node driveflin-setup.mjs [opções]',
    'Usage: node driveflin-setup.mjs [options]',
  ));
  log('');
  log(T(
    '  --dry-run         Mostra cada passo e comando, sem executar nada e sem pedir dados.',
    '  --dry-run         Shows every step and command without running anything or asking for input.',
  ));
  log(T(
    '  --dir <pasta>     Pasta do clone do DriveFlin (padrão: a pasta atual, se for o projeto).',
    '  --dir <folder>    DriveFlin clone folder (default: current folder, if it is the project).',
  ));
  log(T(
    '  --lang pt|en      Idioma das mensagens (padrão: pt).',
    '  --lang pt|en      Message language (default: pt).',
  ));
  log(T(
    '  --name <nome>     Nome do Worker (padrão: o do wrangler.toml, "driveflin"). Ex.: meu-driveflin',
    '  --name <name>     Worker name (default: the one in wrangler.toml, "driveflin"). E.g. my-driveflin',
  ));
  log(T(
    '  --values-file <arquivo.json>  Lê as respostas de um JSON {"GDRIVE_CLIENT_ID": "...", ...} sem perguntar\n' +
    '                    (útil para automação; o arquivo é seu e não é alterado).',
    '  --values-file <file.json>     Reads the answers from a JSON {"GDRIVE_CLIENT_ID": "...", ...} without prompting\n' +
    '                    (handy for automation; the file is yours and is not modified).',
  ));
  log(T('  --help            Mostra esta ajuda.', '  --help            Shows this help.'));
  log('');
  log(T(
    `Requisitos: Node.js ${MIN_NODE_MAJOR}+ e Git. Repositório: ${REPO_URL}`,
    `Requirements: Node.js ${MIN_NODE_MAJOR}+ and Git. Repository: ${REPO_URL}`,
  ));
}

// ─── Processos filhos (Ctrl+C limpo) ────────────────────────────────────────
const children = new Set();
process.on('SIGINT', () => {
  for (const c of children) {
    try { c.kill('SIGINT'); } catch { /* já encerrou */ }
  }
  console.error(T('\nCancelado pelo usuário (Ctrl+C). Nada mais foi executado.', '\nCancelled by user (Ctrl+C). Nothing else was run.'));
  process.exit(130);
});

/**
 * Executa um comando externo. Em --dry-run só imprime.
 * `input` é enviado pelo STDIN (usado para segredos; nunca aparece no comando exibido).
 */
function run(cmd, args, { cwd, input, capture = false, quiet = false, mask = [] } = {}) {
  let shown = [cmd, ...args].join(' ');
  for (const secret of mask) if (secret) shown = shown.split(secret).join('***');
  if (DRY) {
    const extra = [
      cwd ? T(`em ${cwd}`, `in ${cwd}`) : '',
      input !== undefined ? T('valor enviado pelo STDIN, mascarado', 'value sent via STDIN, masked') : '',
    ].filter(Boolean).join('; ');
    log(`  [dry-run] $ ${shown}${extra ? `   (${extra})` : ''}`);
    return Promise.resolve({ code: 0, out: '' });
  }
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      shell: IS_WIN, // npm/npx são .cmd no Windows
      env: process.env,
      stdio: [input !== undefined ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
    });
    children.add(child);
    let out = '';
    if (capture) {
      const hide = (d) => { let t = String(d); for (const v of mask) if (v) t = t.split(v).join('***'); return t; };
      child.stdout.on('data', (d) => { const t = hide(d); out += t; if (!quiet) process.stdout.write(t); });
      child.stderr.on('data', (d) => { const t = hide(d); out += t; if (!quiet) process.stderr.write(t); });
    }
    if (input !== undefined) {
      child.stdin.on('error', () => {}); // o processo pode fechar antes de ler tudo
      child.stdin.end(input, 'utf8');
    }
    child.on('error', (e) => {
      children.delete(child);
      reject(new StepError(T(`Não foi possível executar "${cmd}": ${e.message}`, `Could not run "${cmd}": ${e.message}`)));
    });
    child.on('close', (code) => {
      children.delete(child);
      if (code === 0) resolve({ code, out });
      else reject(new StepError(T(`"${shown}" terminou com código ${code}.`, `"${shown}" exited with code ${code}.`)));
    });
  });
}

// ─── Entrada do usuário ─────────────────────────────────────────────────────
/** Pergunta normal (linha inteira). */
function ask(question) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    let answered = false;
    rl.on('SIGINT', () => { rl.close(); reject(new Cancelled()); });
    rl.on('close', () => { if (!answered) reject(new Cancelled()); });
    rl.question(question, (ans) => { answered = true; rl.close(); resolve(ans); });
  });
}

/** Entrada mascarada: não ecoa nada na tela. Em terminal sem TTY, lê uma linha. */
function askSecret(question) {
  if (!process.stdin.isTTY) return ask(question);
  return new Promise((resolve, reject) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    let buf = '';
    const finish = (fn, val) => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(wasRaw);
      stdin.pause();
      process.stdout.write('\n');
      fn(val);
    };
    const onData = (chunk) => {
      for (const ch of String(chunk)) {
        if (ch === '\u0003') return finish(reject, new Cancelled()); // Ctrl+C
        if (ch === '\r' || ch === '\n' || ch === '\u0004') return finish(resolve, buf);
        if (ch === '\u007f' || ch === '\b') buf = buf.slice(0, -1);
        else if (ch >= ' ') buf += ch;
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    stdin.on('data', onData);
  });
}

// ─── Segredos: nomes, validação e valores fictícios (dry-run) ───────────────
const noSpaces = (v) => /^\S+$/.test(v);
const SECRET_SPECS = [
  {
    name: 'GDRIVE_CLIENT_ID', masked: false, required: true,
    hint: T('Client ID do Google Cloud (termina em .apps.googleusercontent.com)', 'Google Cloud Client ID (ends with .apps.googleusercontent.com)'),
    check: (v) => (/\.apps\.googleusercontent\.com$/.test(v) && noSpaces(v) ? null : T('Formato inválido: esperado algo como 123-abc.apps.googleusercontent.com', 'Invalid format: expected something like 123-abc.apps.googleusercontent.com')),
    fake: '000000000000-exemplo.apps.googleusercontent.com',
  },
  {
    name: 'GDRIVE_CLIENT_SECRET', masked: true, required: true,
    hint: T('Client Secret do Google Cloud (entrada oculta)', 'Google Cloud Client Secret (hidden input)'),
    check: (v) => (v.length >= 16 && noSpaces(v) ? null : T('Valor muito curto ou com espaços.', 'Value too short or contains spaces.')),
    fake: 'GOCSPX-exemplo-ficticio-0000',
  },
  {
    name: 'GDRIVE_REFRESH_TOKEN', masked: true, required: true,
    hint: T('Refresh Token (gerado em generator.driveflin.org; entrada oculta)', 'Refresh Token (generated at generator.driveflin.org; hidden input)'),
    check: (v) => (v.length >= 20 && noSpaces(v) ? null : T('Token muito curto ou com espaços.', 'Token too short or contains spaces.')),
    fake: '1//exemplo-ficticio-0000000000',
  },
  {
    name: 'TMDB_API_KEY', masked: true, required: false,
    hint: T('Chave TMDB (opcional: Enter pula; o DriveFlin já tem uma chave embutida)', 'TMDB key (optional: Enter skips; DriveFlin ships with a built-in key)'),
    check: (v) => (v.length >= 16 && noSpaces(v) ? null : T('Chave muito curta ou com espaços.', 'Key too short or contains spaces.')),
    fake: '0000000000000000exemplo',
  },
  {
    name: 'RCLONE_PASS', masked: true, required: false,
    hint: T('Senha do Rclone Crypt (opcional: só se os arquivos usarem Rclone)', 'Rclone Crypt password (optional: only if files use Rclone)'),
    check: (v) => (noSpaces(v) ? null : T('Não pode conter espaços.', 'Must not contain spaces.')),
    fake: 'senha-ficticia-0000',
  },
  {
    name: 'RCLONE_SALT', masked: true, required: false,
    hint: T('Salt do Rclone Crypt (opcional)', 'Rclone Crypt salt (optional)'),
    check: (v) => (noSpaces(v) ? null : T('Não pode conter espaços.', 'Must not contain spaces.')),
    fake: 'salt-ficticio-0000',
  },
  {
    name: 'GDRIVE_TEAM_DRIVE_ID', masked: false, required: false,
    hint: T('ID do Drive Compartilhado (opcional: Enter pula)', 'Shared Drive ID (optional: Enter skips)'),
    check: (v) => (/^[A-Za-z0-9_-]{10,}$/.test(v) ? null : T('ID inválido (somente letras, números, _ e -).', 'Invalid ID (letters, numbers, _ and - only).')),
    fake: '0AFAKE000000000000',
  },
];

/** Pede um segredo até ser válido (ou pula, se opcional). Nunca imprime o valor. */
let fileValues = null;
async function collectSecret(spec) {
  if (fileValues) {
    const v = String(fileValues[spec.name] ?? '').trim();
    if (!v) {
      if (spec.required) throw new StepError(T(`${spec.name} é obrigatório no --values-file.`, `${spec.name} is required in --values-file.`));
      return null;
    }
    const err = spec.check(v);
    if (err) throw new StepError(`${spec.name}: ${err}`);
    log(`  ${spec.name}: ${T('lido do arquivo', 'read from file')} (${'*'.repeat(8)})`);
    return v;
  }
  if (DRY) {
    log(`  [dry-run] ${spec.name} — ${spec.required ? T('obrigatório', 'required') : T('opcional', 'optional')}; ${spec.masked ? T('entrada mascarada', 'masked input') : T('entrada normal', 'normal input')}. ${T('Valor fictício:', 'Fictitious value:')} ${'*'.repeat(8)}`);
    return spec.fake;
  }
  for (;;) {
    const label = `  ${spec.name}${spec.required ? '' : T(' (opcional)', ' (optional)')}\n  ${spec.hint}\n  > `;
    const raw = spec.masked ? await askSecret(label) : await ask(label);
    const v = String(raw ?? '').trim();
    if (!v) {
      if (spec.required) {
        warn(T('Campo obrigatório.', 'Required field.'));
        continue;
      }
      return null;
    }
    const err = spec.check(v);
    if (err) {
      warn(err);
      continue;
    }
    return v;
  }
}

// ─── Verificações do projeto ────────────────────────────────────────────────
function isDriveflinDir(dir) {
  try {
    const toml = fs.readFileSync(path.join(dir, 'wrangler.toml'), 'utf8');
    return /^\s*name\s*=\s*"driveflin"\s*$/m.test(toml);
  } catch {
    return false;
  }
}

async function resolveProjectDir() {
  if (opts.dir) {
    const dir = path.resolve(opts.dir);
    if (DRY) return dir;
    if (!isDriveflinDir(dir)) {
      throw new StepError(T(`Em "${dir}" não há um projeto DriveFlin (wrangler.toml com name = "driveflin").`, `"${dir}" is not a DriveFlin project (wrangler.toml with name = "driveflin").`));
    }
    return dir;
  }
  const cwd = process.cwd();
  if (isDriveflinDir(cwd)) return cwd;

  const dest = path.resolve(cwd, 'DriveFlin');
  if (isDriveflinDir(dest)) return dest;

  log(T('Nenhum projeto DriveFlin encontrado nesta pasta.', 'No DriveFlin project found in this folder.'));
  if (DRY) {
    log(`  [dry-run] ${T('perguntaria se pode clonar', 'would ask whether to clone')} ${REPO_URL} → ${dest}`);
    await run('git', ['clone', REPO_URL, dest]);
    return dest;
  }
  const ans = await ask(T(`Clonar ${REPO_URL} em ${dest}? [S/n] `, `Clone ${REPO_URL} into ${dest}? [Y/n] `));
  if (ans && !/^(s|sim|y|yes)$/i.test(ans.trim())) {
    throw new StepError(T('Informe a pasta do clone com --dir <pasta>.', 'Pass the clone folder with --dir <folder>.'));
  }
  await run('git', ['clone', REPO_URL, dest]);
  if (!isDriveflinDir(dest)) {
    throw new StepError(T('O clone não contém o projeto DriveFlin esperado.', 'The clone does not contain the expected DriveFlin project.'));
  }
  return dest;
}

/** Verifica se já há login ativo (sem mostrar a conta, por privacidade). */
async function isLoggedIn(dir) {
  try {
    // quiet: a saída do whoami traz a conta; não exibimos nem guardamos.
    await run('npx', ['wrangler', 'whoami'], { cwd: dir, capture: true, quiet: true });
    return true;
  } catch {
    return false;
  }
}

/** Nome do Worker: --name ou o `name` do wrangler.toml. */
function workerName(dir) {
  if (opts.name) return opts.name;
  try {
    const m = fs.readFileSync(path.join(dir, 'wrangler.toml'), 'utf8').match(/^\s*name\s*=\s*"([^"]+)"/m);
    return m ? m[1] : 'driveflin';
  } catch {
    return 'driveflin';
  }
}

/**
 * Título do KV que o wrangler cria sozinho para o binding DRIVEFLIN_CONFIG:
 * "<worker>-<binding em minúsculas, _ vira ->" (ex.: driveflin-driveflin-config).
 */
const KV_BINDING = 'DRIVEFLIN_CONFIG';
const KV_KEY = 'config'; // mesma chave de src/config.ts (KV_CONFIG_KEY)
const kvTitle = (name) => `${name}-${KV_BINDING.toLowerCase().replace(/_/g, '-')}`;

async function findKvNamespaceId(dir, name) {
  const res = await run('npx', ['wrangler', 'kv', 'namespace', 'list'], { cwd: dir, capture: true, quiet: true });
  // O JSON começa numa linha que é só "[" (avisos do wrangler, como "[WARNING]", podem conter "[" antes).
  const m = res.out.match(/^\s*\[\s*$/m);
  if (!m) return null;
  const start = m.index + m[0].indexOf('[');
  let list;
  try { list = JSON.parse(res.out.slice(start, res.out.lastIndexOf(']') + 1)); } catch { return null; }
  const want = kvTitle(name);
  const hit = list.find((n) => n.title === want);
  return hit ? hit.id : null;
}

/**
 * Grava as configurações no KV do Worker (o mesmo que src/config.ts lê). Mescla com o que já existir.
 * Os valores nunca vão para a linha de comando nem para a tela: passam por um arquivo temporário
 * com permissão 0600, apagado logo em seguida.
 */
async function writeConfigToKv(dir, nsId, values) {
  let current = {};
  try {
    const got = await run('npx', ['wrangler', 'kv', 'key', 'get', KV_KEY, '--namespace-id', nsId, '--remote'], { cwd: dir, capture: true, quiet: true });
    const t = got.out.trim();
    const j = t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1);
    if (j) current = JSON.parse(j);
  } catch {
    current = {}; // chave ainda não existe (instalação nova)
  }
  const next = { ...current, ...values, updatedAt: new Date().toISOString() };
  const tmp = path.join(os.tmpdir(), `driveflin-${crypto.randomBytes(8).toString('hex')}.json`);
  try {
    fs.writeFileSync(tmp, JSON.stringify(next), { mode: 0o600 });
    await run('npx', ['wrangler', 'kv', 'key', 'put', KV_KEY, '--namespace-id', nsId, '--remote', '--path', tmp], { cwd: dir, capture: true, quiet: true });
  } finally {
    try { fs.rmSync(tmp, { force: true }); } catch { /* já removido */ }
  }
}

/** Extrai a URL *.workers.dev da saída do deploy. */
function extractWorkersUrl(text) {
  const m = String(text).match(/https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.workers\.dev/i);
  return m ? m[0] : null;
}

/** GET simples em HTTPS (node:https). Devolve o status HTTP ou 0 em falha. */
function probe(url) {
  return new Promise((resolve) => {
    const req = https.get(url, { timeout: 15000 }, (res) => {
      res.resume();
      resolve(res.statusCode || 0);
    });
    req.on('timeout', () => { req.destroy(); resolve(0); });
    req.on('error', () => resolve(0));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ─── Fluxo principal ────────────────────────────────────────────────────────
async function main() {
  if (opts.help) {
    printHelp();
    return 0;
  }

  log(`DriveFlin Auto-Installer v${VERSION}`);
  log(T(
    'Roda no seu computador. Suas credenciais não são enviadas para a equipe nem para terceiros.',
    'Runs on your computer. Your credentials are not sent to the team or to third parties.',
  ));
  if (DRY) {
    log(T(
      '\nMODO DRY-RUN: nada será executado, nada será alterado e nenhum dado será pedido. Os valores abaixo são fictícios.',
      '\nDRY-RUN MODE: nothing will be executed or changed, and no input will be requested. All values shown are fictitious.',
    ));
  }

  step(T('Verificando Node.js', 'Checking Node.js'));
  const major = Number(process.versions.node.split('.')[0]);
  if (major < MIN_NODE_MAJOR) {
    throw new StepError(T(
      `Node.js ${MIN_NODE_MAJOR}+ é necessário (encontrado ${process.versions.node}). Instale em https://nodejs.org`,
      `Node.js ${MIN_NODE_MAJOR}+ is required (found ${process.versions.node}). Install it from https://nodejs.org`,
    ));
  }
  log(`  Node.js ${process.versions.node} ${T('OK', 'OK')}`);

  step(T('Verificando Git', 'Checking Git'));
  if (DRY) {
    log(`  [dry-run] $ git --version`);
  } else {
    await run('git', ['--version'], { capture: true }).catch(() => {
      throw new StepError(T('Git não encontrado. Instale em https://git-scm.com', 'Git not found. Install it from https://git-scm.com'));
    });
  }

  step(T('Localizando o projeto DriveFlin', 'Locating the DriveFlin project'));
  const dir = await resolveProjectDir();
  log(`  ${T('Pasta do projeto', 'Project folder')}: ${dir}`);

  step(T('Instalando dependências (npm install)', 'Installing dependencies (npm install)'));
  await run('npm', ['install'], { cwd: dir });

  step(T('Login na Cloudflare (navegador oficial da Cloudflare)', 'Cloudflare login (official Cloudflare browser flow)'));
  log(T(
    '  O login é feito no site oficial da Cloudflare. Este instalador nunca pede sua senha.',
    '  Login happens on the official Cloudflare site. This installer never asks for your password.',
  ));
  if (DRY) {
    log('  [dry-run] $ npx wrangler whoami   (verifica se já há login; a conta não é exibida)');
    log('  [dry-run] $ npx wrangler login    (abre o navegador oficial da Cloudflare)');
  } else if (await isLoggedIn(dir)) {
    log(`  ${T('Já autenticado; pulando o login.', 'Already authenticated; skipping login.')}`);
  } else {
    await run('npx', ['wrangler', 'login'], { cwd: dir });
  }

  step(T('Banco D1 e KV', 'D1 database and KV'));
  log(T(
    '  Nenhum comando manual: o deploy cria automaticamente o D1 "jellyfin_db_prod" e o KV "DRIVEFLIN_CONFIG"\n' +
    '  (bindings sem id no wrangler.toml). As tabelas e o admin inicial são criados pelo próprio Worker\n' +
    '  no primeiro acesso. O schema.sql NÃO é executado: ele faz DROP TABLE e está defasado.',
    '  No manual commands: the deploy automatically creates the D1 "jellyfin_db_prod" and the KV "DRIVEFLIN_CONFIG"\n' +
    '  (bindings without id in wrangler.toml). The Worker creates the tables and the initial admin on first access.\n' +
    '  schema.sql is NOT run: it contains DROP TABLE and is out of date.',
  ));

  step(T('Coletando configurações (segredos)', 'Collecting settings (secrets)'));
  if (opts.valuesFile) {
    try {
      fileValues = JSON.parse(fs.readFileSync(path.resolve(opts.valuesFile), 'utf8'));
    } catch (e) {
      throw new StepError(T(`Não consegui ler ${opts.valuesFile}: ${e.message}`, `Could not read ${opts.valuesFile}: ${e.message}`));
    }
  }
  const values = {};
  for (const spec of SECRET_SPECS) {
    const v = await collectSecret(spec);
    if (v) values[spec.name] = v;
  }
  if (DRY) log(`  [dry-run] ${T('(os valores reais nunca são exibidos)', '(real values are never displayed)')}`);

  step(T('Publicando o Worker (npm run deploy)', 'Publishing the Worker (npm run deploy)'));
  log(T(
    '  Usa "npm run deploy" (wrangler deploy --keep-vars), que preserva variáveis já existentes.',
    '  Uses "npm run deploy" (wrangler deploy --keep-vars), which preserves existing variables.',
  ));
  const name = workerName(dir);
  const deployArgs = opts.name ? ['run', 'deploy', '--', '--name', name] : ['run', 'deploy'];
  const deploy = await run('npm', deployArgs, { cwd: dir, capture: true });
  let url = DRY ? `https://${name}.exemplo.workers.dev` : extractWorkersUrl(deploy.out);
  if (!url) {
    warn(T('Não encontrei a URL *.workers.dev na saída do deploy.', 'Could not find the *.workers.dev URL in the deploy output.'));
    const typed = await ask(T('Cole a URL do seu Worker (https://...workers.dev): ', 'Paste your Worker URL (https://...workers.dev): '));
    url = String(typed || '').trim().replace(/\/+$/, '');
    if (!/^https:\/\/[a-z0-9.-]+\.workers\.dev$/i.test(url)) {
      throw new StepError(T('URL inválida. As configurações não foram gravadas; rode de novo após o deploy.', 'Invalid URL. Settings were not saved; run again after the deploy.'));
    }
  }

  step(T('Gravando as configurações no KV do seu Worker', 'Saving the settings to your Worker\'s KV'));
  log(T(
    `  Vão para o KV "${kvTitle(name)}" da SUA conta (o mesmo que o DriveFlin lê). Não ficam na tela,\n` +
    '  nem na linha de comando, nem em texto no painel de variáveis da Cloudflare.',
    `  They go to the KV "${kvTitle(name)}" in YOUR account (the one DriveFlin reads). They never appear on screen,\n` +
    '  on the command line, or as plain text in the Cloudflare variables panel.',
  ));
  const names = Object.keys(values);
  if (names.length === 0) {
    log(`  ${T('Nenhum valor informado.', 'No values provided.')}`);
  } else if (DRY) {
    log(`  [dry-run] $ npx wrangler kv namespace list   (${T('acha o id do KV', 'finds the KV id')} "${kvTitle(name)}")`);
    log(`  [dry-run] $ npx wrangler kv key get ${KV_KEY} --namespace-id <id> --remote   (${T('mescla com o que já existe; saída oculta', 'merges with existing; output hidden')})`);
    log(`  [dry-run] $ npx wrangler kv key put ${KV_KEY} --namespace-id <id> --remote --path <tmp 0600>   (${T('arquivo apagado em seguida', 'file deleted right after')})`);
    log(`  ${names.join(', ')} ${T('(simulado)', '(simulated)')}`);
  } else {
    let nsId = null;
    for (let i = 0; i < 4 && !nsId; i++) {
      nsId = await findKvNamespaceId(dir, name);
      if (!nsId) await sleep(3000);
    }
    if (!nsId) {
      throw new StepError(T(
        `Não achei o KV "${kvTitle(name)}". Confira em Workers & Pages > KV e rode o instalador de novo.`,
        `KV "${kvTitle(name)}" not found. Check Workers & Pages > KV and run the installer again.`,
      ));
    }
    await writeConfigToKv(dir, nsId, values);
    log(`  ${names.join(', ')}: ${T('gravados', 'saved')} ✔`);
  }

  step(T('Validando o seu DriveFlin', 'Validating your DriveFlin'));
  const setupUrl = `${url}/setup`;
  if (DRY) {
    log(`  [dry-run] GET ${setupUrl}  (200 ou 401 = ok)`);
  } else {
    // Até 4 tentativas: logo após o deploy a rota pode demorar a propagar.
    let last = 0;
    for (let attempt = 1; attempt <= 4; attempt++) {
      last = await probe(setupUrl);
      if (last === 200 || last === 401) break;
      log(`  ${T('Tentativa', 'Attempt')} ${attempt}: HTTP ${last || 'sem resposta'}; ${T('aguardando propagação...', 'waiting for propagation...')}`);
      if (attempt < 4) await sleep(6000);
    }
    if (last === 200 || last === 401) {
      log(`  ${T('OK: /setup respondeu HTTP', 'OK: /setup responded HTTP')} ${last}.`);
    } else {
      warn(T(
        `/setup respondeu HTTP ${last || 'sem resposta'}. Aguarde 1 minuto e acesse ${setupUrl} manualmente.`,
        `/setup responded HTTP ${last || 'no response'}. Wait 1 minute and open ${setupUrl} manually.`,
      ));
    }
  }

  log(DRY
    ? T('\n✔ Simulação concluída (nada foi instalado).', '\n✔ Simulation complete (nothing was installed).')
    : T('\n✔ Instalação concluída.', '\n✔ Installation complete.'));
  log(`  ${T('Painel', 'Admin panel')}: ${setupUrl}`);
  log(T(
    '  Login inicial: usuário "admin", senha "admin".\n  ⚠  TROQUE A SENHA PADRÃO imediatamente (Painel > Usuários).',
    '  Initial login: user "admin", password "admin".\n  ⚠  CHANGE THE DEFAULT PASSWORD immediately (Dashboard > Users).',
  ));
  log(`  ${T('Vídeos de apoio', 'Support videos')}: ${TUTORIAL_URL}`);
  return 0;
}

main()
  .then((code) => {
    if (DRY) log(T('\nDry-run concluído. Nada foi executado.', '\nDry-run finished. Nothing was executed.'));
    process.exit(code);
  })
  .catch((err) => {
    if (err instanceof Cancelled) {
      console.error(T('\nCancelado pelo usuário.', '\nCancelled by user.'));
      process.exit(130);
    }
    console.error(`\n✖ ${err.message || err}`);
    console.error(T(
      `  Dica: confira a seção "Suporte" em installer/README.md ou fale com a equipe.`,
      `  Tip: see the "Support" section in installer/README.md or contact the team.`,
    ));
    process.exit(1);
  });
