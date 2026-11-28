/**
 * Single-pass rendering: replaces ${key} with ctx[key]
 * - leaves unknown keys intact
 */
export function renderOnce(str, ctx, missing = null) {
  if (typeof str !== 'string') return str;

  // FULL replacement
  const fullMatch = str.match(/^\$\{([\w.]+)\}$/);
  if (fullMatch) {
    const path = fullMatch[1];
    const value = resolvePath(ctx, path);

    if (value === undefined) {
      missing?.add(path);
      return str;
    }

    // return raw value (not stringified)
    return value;
  }

  // PARTIAL replacement
  return str.replace(/\$\{([\w.]+)\}/g, (_, path) => {
    const value = resolvePath(ctx, path);

    if (value === undefined) {
      missing?.add(path);
      return `\${${path}}`;
    }

    return typeof value === 'string'
      ? value
      : JSON.stringify(value);
  });
}



function resolvePath(ctx, path) {
  // Fast path: exact key exists
  if (path in ctx) return ctx[path];

  // No dot and not found → missing
  if (!path.includes('.')) return undefined;

  // Deep path
  let current = ctx;
  for (const key of path.split('.')) {
    if (current && typeof current === 'object' && key in current) {
      current = current[key];
    } else {
      return undefined;
    }
  }
  return current;
}

/**
 * Returns true if the value contains nested objects/arrays
 * (i.e. "multi-level" structure like { workflow: [ { step } ] })
 * Returns false for strings, numbers, or flat structures of primitives
 */
function hasMultiLevelStructure(value) {
  if (value === null || typeof value !== 'object') return false;

  if (Array.isArray(value)) {
    // multi-level if any element is itself an object/array
    return value.some(item => item !== null && typeof item === 'object');
  }

  // plain object: multi-level if any value is an object/array
  return Object.values(value).some(v => v !== null && typeof v === 'object');
}

export function renderArgs(args, ctx, missing) {
  function renderValue(value) {
    // strings
    if (typeof value === 'string') {
      // FULL replacement
      const fullMatch = value.match(/^\$\{([\w.]+)\}$/);

      if (fullMatch) {
        const path = fullMatch[1];
        const resolved = resolvePath(ctx, path);

        if (resolved === undefined) {
          missing.add(path);
          return value;
        }

        return resolved;
      }

      // PARTIAL replacement
      return value.replace(/\$\{([\w.]+)\}/g, (_, path) => {
        const resolved = resolvePath(ctx, path);

        if (resolved === undefined) {
          missing.add(path);
          return `\${${path}}`;
        }

        return typeof resolved === 'string'
          ? resolved
          : JSON.stringify(resolved);
      });
    }

    // arrays
    if (Array.isArray(value)) {
      return value.map(renderValue);
    }

    // objects
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, renderValue(v)])
      );
    }

    // numbers, booleans, null, undefined
    return value;
  }

  return renderValue(args);
}



export function replaceNynoVariables(node, context = {}) {
 const missing = new Set();

  // 1. Rendered keys exists to prevent 
  if (!context.__renderedKeys) context.__renderedKeys = [];

  // Step-specific context additions
  const nodeContext = node.context || {};
  const mergedContext = { ...context, ...nodeContext };
  for (const k of Object.keys(nodeContext)) {
    if ((context.NYNO_RENDER_VARS ?? true) && !context.__renderedKeys.includes(k)) {
      context[k] = renderOnce(nodeContext[k], mergedContext);
    } else {
      context[k] = nodeContext[k]; 
    }
  }

  // add all keys to already rendered
  for (const k of Object.keys(context)) {
    if (!context.__renderedKeys.includes(k)) {
      context.__renderedKeys.push(k);
    }
  }



  let args;
  // skip rendering args/missing errors only for subworkflow steps

const subworkflowBool = node.step === 'subworkflow' && typeof (node.args[0] ?? null) !== "string";
const swfArgs = node.args;
  if (node.step === 'subworkflow' && typeof (node.args[0] ?? null) !== "string") {
	  args = node.args; // skip args rendering if step embeds workflow object instead of string/variable
  } else {
  	args = renderArgs(node.args || [], context, missing);
}

if (missing.size > 0) {
    return [true, [], { missing: [...missing] }];
  }

  return [ false, args, context ]; // error false
}
