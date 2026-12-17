import fs from "fs";
import path from "path";
import { runPython, loadPython } from './runPython.js';
import { runWasm, loadWasm } from './runWasm.js';
import { pathToFileURL } from 'url';

// ---------------------------------------------------------------------------
// Singletons
// ---------------------------------------------------------------------------
let functions = null;      // extension functions (loaded once)
let permissions = null;    // per‑extension permission requirements (loaded once)
let _allowedPermsCache = null; // cached normalized env permissions

// ---------------------------------------------------------------------------
// Permission helpers
// ---------------------------------------------------------------------------
const ALL_PERMISSIONS = ['read_http', 'write_http', 'read_fs', 'write_fs'];

const PERMISSION_GROUPS = {
  all: ALL_PERMISSIONS,
  fs: ['read_fs', 'write_fs'],
  http: ['read_http', 'write_http']
};

/**
 * Normalize the comma‑separated process.env.NYNO_PERMISSIONS string into a Set.
 * Expands group shorthands:
 *   "all"  → read_http, write_http, read_fs, write_fs
 *   "fs"   → read_fs, write_fs
 *   "http" → read_http, write_http
 * Individual permissions (e.g. "read_fs") are kept as‑is.
 */
export function normalizePermissions(parts) {
  const set = new Set();
  parts = parts
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);

  for (const part of parts) {
    if (PERMISSION_GROUPS[part]) {
      for (const p of PERMISSION_GROUPS[part]) set.add(p);
    } else {
      // unknown token – keep it so it can still match if the file uses it
      set.add(part);
    }
  }
  return [...set];
  }

/** Lazily compute (and cache) the allowed permission set from the env. */
function getAllowedPermissions() {
  if (_allowedPermsCache === null) {
    let permissions = process.env.NYNO_PERMISSIONS ?? '';
    permissions = permissions.split(',');
    _allowedPermsCache = normalizePermissions(permissions);
  }
  return _allowedPermsCache;
}

// ---------------------------------------------------------------------------
// Extension loading (singleton – runs once)
// ---------------------------------------------------------------------------

export async function loadExtensions(dirs) {
  if (functions) return functions; // already loaded

  // ------------------------------------------------------------------
  // 1. Discover every step directory across all dirs (parallel readdir)
  // ------------------------------------------------------------------
  const dirLists = await Promise.all(
    dirs.map(async (dir) => {
      try {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        return entries
          .filter((e) => e.isDirectory())
          .map((e) => {
            const stepName = e.name;
            const extKey = stepName.toLowerCase().replace(/-/g, '_');
            let exportName = extKey;
            if (exportName === 'if') exportName = '_' + exportName;
            return {
              stepName,
              extKey,
              exportName,
              stepDir: path.join(dir, stepName),
            };
          });
      } catch (e) {
        console.error('[Worker] Failed reading dir', dir, e);
        return [];
      }
    })
  );

  // Flatten while preserving order: dirs[0] steps first, then dirs[1], etc.
  const steps = dirLists.flat();

  // ------------------------------------------------------------------
  // 2. Load permissions + command for every step in parallel
  // ------------------------------------------------------------------
  const results = await Promise.all(
    steps.map(async (step) => {
      // One async listing of the step folder – no sync existsSync
      let fileSet = new Set();
      try {
        const files = await fs.promises.readdir(step.stepDir);
        fileSet = new Set(files);
      } catch (e) {
        // unreadable step dir → treat as empty
      }

      // ---- permissions.txt ----
      let perms = null; // null means "file does not exist"
      if (fileSet.has('permissions.txt')) {
        try {
          const content = await fs.promises.readFile(
            path.join(step.stepDir, 'permissions.txt'),
            'utf-8'
          );
          perms = content
            .split('\n')
            .map((line) => line.trim().toLowerCase())
            .filter(Boolean);
        } catch (e) {
          console.error('[Worker] Failed reading permissions for', step.stepName, e);
          perms = [];
        }
      }

      // ---- command file ----
      let func = null;
      const jsName = ['command.jt', 'command.ts', 'command.js'].find((f) => fileSet.has(f));
      const jsFile = jsName ? path.join(step.stepDir, jsName) : null;
      const hasPy = fileSet.has('command.py');
      const hasWasm = fileSet.has('command.wasm');

      try {
        if (jsFile) {
          const mod = await import(pathToFileURL(jsFile).href);
          if (typeof mod[step.exportName] === 'function') {
            func = mod[step.exportName];
          }
        } else if (hasPy) {
          func = { python: true, instance: await loadPython(step.exportName) };
        } else if (hasWasm) {
          func = { wasm: true, instance: await loadWasm(step.exportName) };
        }
      } catch (e) {
        console.error('[Worker] Failed loading', step.stepName, e);
      }

      return { extKey: step.extKey, perms, func };
    })
  );

  // ------------------------------------------------------------------
  // 3. Merge in original order (sequential, but trivial work)
  //    - functions: first successful load wins
  //    - permissions: last dir that had the file wins (matches old behavior)
  // ------------------------------------------------------------------
  const FUNCTIONS = {};
  const PERMISSIONS = {};

  for (const { extKey, perms, func } of results) {
    if (perms !== null) PERMISSIONS[extKey] = perms;
    if (!FUNCTIONS[extKey] && func) FUNCTIONS[extKey] = func;
  }

  functions = FUNCTIONS;
  permissions = PERMISSIONS;
  return FUNCTIONS;
}

// Backward‑compatible alias (in case other files still import loadAllExtensions)
export const loadAllExtensions = loadExtensions;

/** Optional getter if you need the permissions map elsewhere. */
export function getExtensionPermissions() {
  return permissions || {};
}

// ---------------------------------------------------------------------------
// Job processing with permission gate
// ---------------------------------------------------------------------------
export async function processJob(FUNCTIONS, extName, prevArgs, prevContext, permissionsOverride = null) {
  const args = prevArgs;
  const context = prevContext;

  const fnName = extName.toLowerCase().replace(/-/g, '_');

  // --- Permission check -------------------------------------------------
  const requiredPerms = (permissions && permissions[fnName]) || [];
  if (requiredPerms.length > 0) {
    // Use the per‑request override if supplied, otherwise fall back to env
    const allowed = permissionsOverride || getAllowedPermissions();
    const missing = requiredPerms.filter(p => !allowed.includes(p));
    if (missing.length > 0) {
      return [-1, { error: `permission denied. missing: ${missing.join(', ')}` }];
    }
  }
  // -----------------------------------------------------------------------

  try {
    const fn = FUNCTIONS[fnName];
    if (!fn) {
      return [-1, { error: `unknown function: ${fnName}` }];
    }

    let full_result;
    if ('wasm' in fn) {
      const instance = fn.instance;
      console.log('wasm fn instance', instance);
      const result = await runWasm(instance, args, context);
      console.log('wasm instance result', result);
      full_result = [result[0], result[1]];
    } else if ('python' in fn) {
      const instance = fn.instance;
      console.log('python fn instance', instance);
      const result = await runPython(instance, args, context);
      console.log('python instance result', result);
      full_result = [result[0], result[1]];
    } else {
      const result = await fn(args, context);
      full_result = [result[0], result[1]];
    }

    return full_result;
  } catch (e) {
    return [-1, { error: (e.message || 'worker error') }];
  }
}
