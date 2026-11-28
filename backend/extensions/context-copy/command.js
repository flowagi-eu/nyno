// extensions/nyno-copy-context/command.js

export async function context_copy(args, context) {
  try {
    const key = args?.[0];
    const value = args?.[1];

    if (!key) {
      context["copy_context_error"] = { error_message: "Missing key in args[0]" };
      return [-1, context];
    }

    // Direct assignment (no set_context, no nesting)
    context[key] = value;

    return [0, context];
  } catch (err) {
    context["copy_context_error"] = { error_message: err.message };
    return [-1, context];
  }
}
