
import { join } from 'path';
import { readFileSync, existsSync } from 'fs';
import yaml from './vendor/js-yaml.min.js';
import { runTaskSync } from '../backend/taskmanager.config.ts';



// --- minimal .env loader (replaces dotenv) ---
function loadEnv(file = '.env') {
  const path = join(process.cwd(), file);
  if (!existsSync(path)) return;

  const parsed = {};
  const lines = readFileSync(path, 'utf8').split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue; // skip blanks & comments

    const clean = trimmed.replace(/^export\s+/, ''); // optional "export " prefix
    const eq = clean.indexOf('=');
    if (eq === -1) continue;

    const key = clean.slice(0, eq).trim();
    let val = clean.slice(eq + 1).trim();

    // strip surrounding quotes: "SOME ENV" → SOME ENV
    if ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }

    if (key) parsed[key] = val; // last one wins within the file
  }

  // apply to process.env only if not already set (shell env takes precedence)
  for (const [k, v] of Object.entries(parsed)) {
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

console.log(JSON.stringify([Date.now(), "info", 'Loading .env']));
loadEnv(); // reads ./.env from current working directory

// --- CLI parsing: --permit (repeatable + CSV) ---
const parseArgs = (argv) => {
  const permits = new Set();
  const files = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '-h' || arg === '--help') {
      console.log(`Usage: nyno <workflow.yml> [options]

Options:
  --permit <list>   Permissions, comma-separated and/or repeatable
                    e.g. --permit http,write_fs  or  --permit http --permit write_fs
  -h, --help        Show this help`);
      process.exit(0);
    }

    if (arg === '--permit') {
      const val = argv[++i];
      if (!val || val.startsWith('--')) {
        console.error('❌ --permit requires a value');
        process.exit(1);
      }
      val.split(',').map(s => s.trim()).filter(Boolean).forEach(p => permits.add(p));
    }
    else if (arg.startsWith('--permit=')) {
      arg.slice('--permit='.length)
         .split(',')
         .map(s => s.trim())
         .filter(Boolean)
         .forEach(p => permits.add(p));
    }
    else if (arg.startsWith('--')) {
      console.error(`❌ Unknown flag: ${arg}`);
      process.exit(1);
    }
    else {
      files.push(arg);
    }
  }

  return { permits: [...permits], file: files[0] };
};

const { permits, file } = parseArgs(process.argv.slice(2));

if (!file) {
  console.error('❌ Missing workflow file');
  console.error('Usage: nyno <workflow.yml> --permit http,write_fs');
  process.exit(1);
}

// Set permissions as comma-separated env var
process.env.NYNO_PERMISSIONS = permits.join(',');


if(process.env.NYNO_PERMISSIONS.trim().length===0){
 //console.error(`🔐 NYNO_PERMISSIONS=none`);
} else {
 //console.error(`🔐 NYNO_PERMISSIONS=${process.env.NYNO_PERMISSIONS}`);
  console.log(JSON.stringify([Date.now(), "success", "Permissions granted:" + process.env.NYNO_PERMISSIONS]));
}

const NYNO_DIRS = (process.env.NYNO_EXTENSION_DIRS ?? '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);




console.log(JSON.stringify([Date.now(), "info", 'Extensions dirs: ' + NYNO_DIRS.join(', ')]));


if (NYNO_DIRS.length === 0) {
  console.error('❌ Missing NYNO_EXTENSION_DIRS');
  console.error('Usage: nyno <workflow.yml> --permit http,write_fs');
  process.exit(1);
}

// --- Load workflow with js-yaml ---
console.log(JSON.stringify([Date.now(), "info", 'Loading workflow: ' + file]));
const text = readFileSync(file, 'utf8');
const {workflow,context} = yaml.load(text);

// Run

const result = await runTaskSync(NYNO_DIRS, workflow,context);

//console.log(JSON.stringify(result, true, 2));
