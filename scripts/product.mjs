import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const config = JSON.parse(readFileSync('product.json', 'utf8'));
const args = process.argv.slice(2), command = args[0] || 'help';
const generator = args.includes('--with-generator');
let child;
process.umask(0o077);
const probe = (file, argv = ['--version']) => {
  const r = spawnSync(file, argv, { encoding: 'utf8', timeout: 15000 });
  return r.status === 0 ? r.stdout.trim() : null;
};
function pgBin() {
  const index = args.indexOf('--pg-bin');
  if (index >= 0 && !args[index + 1]) throw Error('--pg-bin needs a directory.');
  const candidates = [args[index + 1] && index >= 0 ? args[index + 1] : null,
    process.env.PRODUCT_PG_BIN, process.env[config.pgVariable],
    ...String(process.env.PATH || '').split(':')].filter(Boolean);
  if (process.platform === 'darwin') candidates.push('/opt/homebrew/opt/postgresql@19/bin', '/usr/local/opt/postgresql@19/bin', '/Applications/Postgres.app/Contents/Versions/19/bin');
  if (process.platform === 'linux') candidates.push('/usr/lib/postgresql/19/bin');
  return candidates.map(p => resolve(p)).find(p => /PostgreSQL\) 19\./.test(probe(join(p, 'postgres')) || ''));
}
function requireNode() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 26 || (major === 26 && minor < 7)) throw Error('Install Node.js 26.7 or later, then retry.');
  if (process.platform === 'win32') throw Error('This local release supports macOS and Linux; Windows is outside its verified scope.');
  if (Number((probe('npm') || '0').split('.')[0]) < 11) throw Error('Install npm 11 or later and make it available on PATH.');
}
function python() {
  const choices = [process.env.PRODUCT_PYTHON, 'python3.13', 'python3'].filter(Boolean);
  const found = choices.find(p => /^Python 3\.13\./.test(probe(p) || ''));
  if (!found) throw Error('Install Python 3.13, or set PRODUCT_PYTHON to its executable.');
  return found;
}
const venv = join(root, '.venv', 'bin', 'python');
function dotnet() {
  return process.env.CASELANE_DOTNET_BIN || (existsSync('.artifacts/dotnet/dotnet') ? resolve('.artifacts/dotnet/dotnet') : 'dotnet');
}
function prerequisites() {
  requireNode();
  if (config.python) python();
  if (generator && config.slug !== 'citedesk') throw Error('--with-generator applies only to CiteDesk.');
  if (generator && (process.platform !== 'darwin' || process.arch !== 'arm64')) throw Error('Local MLX generation requires Apple Silicon macOS. Source quotes work without MLX.');
  if (config.postgres && !pgBin()) throw Error('PostgreSQL 19 tools were not found. Supply --pg-bin /path/to/bin or PRODUCT_PG_BIN. No system installation or existing database is modified.');
  if (config.slug === 'caselane' && !probe(dotnet(), ['--list-sdks'])?.split('\n').some(x => x.startsWith('10.0.405 '))) throw Error('Install the .NET SDK 10.0.405 pinned in global.json, or set CASELANE_DOTNET_BIN.');
}
async function run(file, argv, env = {}) {
  console.log('• ' + (file === venv ? '.venv/bin/python' : file) + ' ' + argv.join(' '));
  await new Promise((yes, no) => {
    child = spawn(file, argv, { cwd: root, stdio: 'inherit', env: { ...process.env, NPM_CONFIG_CACHE: process.env.NPM_CONFIG_CACHE || join(root, '.artifacts/npm-cache'), PIP_CACHE_DIR: process.env.PIP_CACHE_DIR || join(root, '.artifacts/pip-cache'), ...env } });
    child.once('error', no);
    child.once('exit', (code, signal) => { child = null; code === 0 ? yes() : no(Error(signal ? `Stopped by ${signal}.` : `A step failed (exit ${code}). Resolve the displayed error before retrying.`)); });
  });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  if (child && child.exitCode === null) child.kill(signal);
  else process.exit(signal === 'SIGINT' ? 130 : 143);
});
try {
  if (command === 'help' || command === '--help') {
    console.log(`${config.name} ${config.version}\n\nnode scripts/product.mjs check\nnode scripts/product.mjs install\nnode scripts/product.mjs start\n\n${config.postgres ? 'PostgreSQL: add --pg-bin /path/to/bin to install/start/check.\n' : ''}${config.slug === 'citedesk' ? 'Optional Apple Silicon generation: add --with-generator to install and start. Installation explicitly downloads pinned local models.\n' : ''}This launcher keeps the original local backend and data boundaries. Ctrl-C stops the running app. Read docs/USER_GUIDE.md for persistence and recovery.`);
  } else if (command === 'check') {
    prerequisites();
    console.log(`${config.name}: base prerequisites are ready. ${config.postgres ? 'PostgreSQL 19 detected. ' : ''}${existsSync(config.pythonApp ? '.venv/bin/python' : 'node_modules') ? 'Project dependencies are present; use install to restore the locked versions.' : 'Run install to prepare project dependencies.'}`);
    if (config.slug === 'citedesk') console.log('Source quotes do not simulate generation. MLX generation is enabled only with --with-generator.');
  } else if (command === 'install') {
    prerequisites();
    if (config.pythonApp) {
      if (!existsSync(venv)) await run(python(), ['-m', 'venv', '.venv']);
      await run(venv, ['-m', 'pip', 'install', '--upgrade', 'pip==26.3.1']);
      await run(venv, ['-m', 'pip', 'install', '--require-hashes', '-r', generator ? 'requirements-mlx.lock' : 'requirements.lock']);
      if (config.slug === 'auditpilot') await run(venv, ['-m', 'playwright', 'install', 'chromium']);
      if (config.slug === 'directorygate') await run(venv, ['scripts/bootstrap_tools.py']);
      if (config.slug === 'citedesk') await run(venv, ['-m', 'citedesk', 'prepare', ...(generator ? ['--with-generator'] : [])], { HF_HUB_DISABLE_TELEMETRY: '1' });
      await run('npm', ['--prefix', 'frontend', 'ci']);
      await run('npm', ['--prefix', 'frontend', 'run', 'build']);
    } else {
      await run('npm', ['ci']);
      if (config.slug === 'vaultrail') await run(python(), ['scripts/bootstrap.py']);
      if (config.slug === 'rowport' || config.slug === 'caselane') await run(process.execPath, ['scripts/setup.mjs']);
      await run('npm', ['run', 'build']);
    }
    console.log(`${config.name}: locked dependencies and production build completed. Run start.`);
  } else if (command === 'start') {
    prerequisites();
    if (!existsSync(config.pythonApp ? venv : 'node_modules')) throw Error('Run install first.');
    const builtPage = config.slug === 'caselane' ? 'frontend/dist/browser/index.html' : 'frontend/dist/index.html';
    if (!existsSync(builtPage)) throw Error('The production frontend is missing. Run install to build it before starting.');
    console.log(`${config.name} ${config.version}: ${config.localUrl}\nLocal application. Synthetic examples; no external messages or payments are sent.`);
    const env = config.postgres && config.pgVariable ? { [config.pgVariable]: pgBin() } : {};
    if (config.slug === 'opsrelay') {
      await run(venv, ['scripts/local_postgres.py', 'start', '--bin', pgBin()]);
      console.log('The private PostgreSQL workspace remains available after the HTTP app stops. See docs/USER_GUIDE.md to stop it.');
    }
    if (config.slug === 'citedesk') await run(venv, ['-m', 'citedesk', ...(generator ? ['--generator'] : [])], { HF_HUB_DISABLE_TELEMETRY: '1' });
    else if (config.pythonApp) await run(venv, config.start, env);
    else if (config.slug === 'vaultrail') await run(python(), config.start, env);
    else await run(process.execPath, config.start, env);
  } else throw Error('Unknown command. Use node scripts/product.mjs help.');
} catch (error) { console.error('\n' + error.message); process.exitCode = 1; }
