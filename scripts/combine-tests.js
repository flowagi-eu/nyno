#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';

const MASK = '**********';

const DEFAULT_SECRET_PATTERNS = [
  'api_',
  'apikey',
  'api-key',
  'secret',
  'token',
  'password',
  'passwd',
  'credential',
  'private_key',
  'private-key',
  'access_key',
  'access-key',
  'auth'
];

function usage() {
  console.error(
    'Usage: node convert-jsonl.js <workflow.yml> <logs...jsonl> [--out tests.json] [--command "nyno11 workflow.yml"] [--patterns "api_,secret_,token"]\n' +
    'Example: node convert-jsonl.js workflow.yml logs/*.jsonl --out tests.json\n' +
    'Keys containing any pattern (case-insensitive) get their values masked in the YAML workflow and in parsed log entries.'
  );
  process.exit(1);
}

function parseArgs(argv) {
  const positional = [];
  let outputFile = 'tests.json';
  let command = null;
  let patterns = DEFAULT_SECRET_PATTERNS;

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') {
      if (!argv[i + 1]) usage();
      outputFile = argv[++i];
    } else if (argv[i] === '--command') {
      if (!argv[i + 1]) usage();
      command = argv[++i];
    } else if (argv[i] === '--patterns') {
      if (!argv[i + 1]) usage();
      const custom = argv[++i].split(',').map(s => s.trim()).filter(Boolean);
      if (custom.length > 0) patterns = custom;
    } else if (argv[i].startsWith('--')) {
      usage();
    } else {
      positional.push(argv[i]);
    }
  }

  if (positional.length < 2) usage();

  return {
    workflowFile: positional[0],
    logFiles: positional.slice(1),
    outputFile,
    command,
    patterns
  };
}

function readJsonl(file) {
  const content = fs.readFileSync(file, 'utf8');
  const logs = [];

  content.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim();

    if (!trimmed) return;

    let entry;

    try {
      entry = JSON.parse(trimmed);
    } catch (error) {
      throw new Error(
        `${file}:${index + 1}: invalid JSON: ${error.message}`
      );
    }

    if (!Array.isArray(entry) || entry.length !== 3) {
      throw new Error(
        `${file}:${index + 1}: expected [timestamp, level, text]`
      );
    }

    logs.push(entry);
  });

  return logs;
}

// Masks values of object keys whose name matches a pattern (case-insensitive).
function maskSecrets(data, patterns = DEFAULT_SECRET_PATTERNS) {
  const lowered = patterns.map(p => p.toLowerCase());

  function walk(obj) {
    if (!obj || typeof obj !== 'object') return obj;

    if (Array.isArray(obj)) {
      for (const item of obj) {
        walk(item);
      }
      return obj;
    }

    for (const key of Object.keys(obj)) {
      if (lowered.some(pattern => key.toLowerCase().includes(pattern))) {
        obj[key] = MASK;
        continue;
      }

      walk(obj[key]);
    }

    return obj;
  }

  return walk(data);
}

// Masks `key: value` pairs in raw YAML text where the key matches a pattern.
// Line-based so comments, quoting and formatting are preserved.
function maskYamlSecrets(yamlText, patterns = DEFAULT_SECRET_PATTERNS) {
  const lowered = patterns.map(p => p.toLowerCase());
  const eol = yamlText.includes('\r\n') ? '\r\n' : '\n';
  let maskedCount = 0;

  const lines = yamlText.split(/\r?\n/).map(line => {
    const match = line.match(/^(\s*(?:-\s+)?)([^:#]+?)(\s*:\s*)(.*)$/);
    if (!match) return line;

    const [, prefix, key, colon, rawValue] = match;

    if (!lowered.some(p => key.trim().toLowerCase().includes(p))) return line;

    // Separate a trailing ` # comment` from the value (quote-aware).
    let value = rawValue;
    let trailingComment = '';
    const trimmedStart = rawValue.trimStart();
    if (trimmedStart.startsWith('"') || trimmedStart.startsWith("'")) {
      const quote = trimmedStart[0];
      const end = trimmedStart.indexOf(quote, 1);
      if (end !== -1) {
        const valueEnd = rawValue.indexOf(trimmedStart) + end + 1;
        value = rawValue.slice(0, valueEnd);
        trailingComment = rawValue.slice(valueEnd);
      }
    } else {
      const commentIdx = rawValue.indexOf(' #');
      if (commentIdx !== -1) {
        trailingComment = rawValue.slice(commentIdx);
        value = rawValue.slice(0, commentIdx);
      }
    }

    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith('#')) return line; // nested block, mask children instead

    let masked;
    if (
      trimmed.length > 1 &&
      ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
       (trimmed.startsWith("'") && trimmed.endsWith("'")))
    ) {
      masked = trimmed[0] + MASK + trimmed[trimmed.length - 1];
    } else {
      masked = MASK;
    }

    maskedCount++;
    return `${prefix}${key}${colon}${masked}${trailingComment}`;
  });

  return { text: lines.join(eol), maskedCount };
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  const workflowFileName = path.basename(args.workflowFile);
  const rawWorkflow = fs.readFileSync(args.workflowFile, 'utf8');

  const { text: workflow, maskedCount } = maskYamlSecrets(
    rawWorkflow,
    args.patterns
  );

  const command =
    args.command || `nyno11 ${workflowFileName}`;

  const tests = args.logFiles.map((logFile, index) => ({
    id: `test-${index + 1}`,
    label: `Test #${index + 1}`,
    command,
    workflowFileName,
    logs: readJsonl(logFile).map(entry => maskSecrets(entry, args.patterns)),
    workflow
  }));

  fs.writeFileSync(
    args.outputFile,
    JSON.stringify(tests, null, 2) + '\n',
    'utf8'
  );

  console.log(
    `Created ${args.outputFile} with ${tests.length} test(s).`
  );
  if (maskedCount > 0) {
    console.log(
      `Masked ${maskedCount} secret value(s) in ${workflowFileName}.`
    );
  }
}

try {
  main();
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exit(1);
}
