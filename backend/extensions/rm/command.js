//
export async function nyno_rm(args, context) {
    const setName = context?.set ?? "prev";
  try {

    const writeFs = context.system.fs_write;

    const input = args?.[0];

    if (!input) {
      context[setName + "_error"] = {
        error_message: "no path provided",
      };
      return -1;
    }

    context[setName] = await writeFs.rm(input);

    return 0;
  } catch (err) {
    context[setName + "_error"] = {
      error_message: err.message || "rm failed",
    };

    return -1;
  }
}
