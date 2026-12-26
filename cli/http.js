#!/usr/bin/env node
import { join } from 'path';
import { readFile } from 'node:fs/promises';
import { readFileSync, existsSync } from 'fs';

import yaml from './vendor/js-yaml.min.js';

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


function parseArgs(argv) {
  let workflowFile = null;
  const permissions = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '--permit' || arg.startsWith('--permit=')) {
      let value;
      if (arg === '--permit') {
        value = argv[++i];
      } else {
        value = arg.slice('--permit='.length);
      }

      if (!value) {
        console.error('error: --permit requires a value, e.g. --permit="fs,http"');
        process.exit(1);
      }

      for (const p of value.split(',')) {
        const trimmed = p.trim();
        if (trimmed) permissions.push(trimmed);
      }
    } else if (arg === '-h' || arg === '--help') {
      console.log('usage: nyno10 [--permit="fs,http,..."] <workflow.yml>');
      process.exit(0);
    } else if (!workflowFile) {
      workflowFile = arg;
    } else {
      console.error(`error: unexpected argument: ${arg}`);
      process.exit(1);
    }
  }

  if (!workflowFile) {
    console.log('usage: nyno10 [--permit="fs,http,..."] <workflow.yml>');
    process.exit(1);
  }

  return { workflowFile, permissions };
}

const BASE = process.env.NYNO_BASE ?? 'http://0.0.0.0:9099';
const AUTH = process.env.NYNO_SECRET_API_KEY ?? 'change_me';
const TIMEOUT_MS = Number(process.env.NYNO_STREAM_TIMEOUT_MS ?? 600_000);

const { workflowFile: WORKFLOW_FILE, permissions: PERMISSIONS } = parseArgs(process.argv.slice(2));

async function main() {
  const yamlText = await readFile(WORKFLOW_FILE, 'utf8');
  const workflow = yaml.load(yamlText);

  // Build the POST body, adding "permissions" when --permit was given.
  const body = { ...workflow };
  if (PERMISSIONS.length > 0) {
    body.permissions = PERMISSIONS;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(`${BASE.replace(/\/$/, '')}/stream`, {
      method: 'POST',
      headers: {
        Authorization: AUTH,
        'Content-Type': 'application/json',
        Accept: 'application/x-ndjson',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`POST /stream failed ${res.status}: ${await res.text()}`);
    }

    if (!res.body) {
      throw new Error('Server returned no response stream');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let newline;

      while ((newline = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);

        if (!line.trim()) continue;

        // Print every JSONL line exactly as received.
        console.log(line);

        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }

        if (message[1] === 'end') {
          await reader.cancel();
          return;
        }
      }
    }

    // Handle a final line without a trailing newline.
    if (buffer.trim()) {
      console.log(buffer);
    }
  } finally {
    clearTimeout(timeout);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
