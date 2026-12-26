async function file_list(args, context) {
  const setName = context?.set ?? "prev";
  const input = args?.[0] ?? ".";
  const readFs = context.system.fs_read;
  const writeFs = context.system.fs_write;
  return main(setName, input, readFs, writeFs);
}
async function main(setName, input, readFs, writeFs) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof input !== "string") {
    throw new TypeError("input must be string");
  }
  if (readFs === null || typeof readFs !== "object") {
    throw new TypeError("readFs must be object");
  }
  if (writeFs === null || typeof writeFs !== "object") {
    throw new TypeError("writeFs must be object");
  }
  const newContext = {};
  try {
    await writeFs.mkdir(input);
    const [retCode, ctx] = await readFs.ls(input);
    newContext[setName] = ctx;
    return [retCode, newContext];
  } catch (err) {
    const newContext2 = {};
    newContext2[setName + "_error"] = {
      error_message: err?.message || "file_list failed"
    };
    return [-1, newContext2];
  }
}
export {
  file_list,
  main
};
