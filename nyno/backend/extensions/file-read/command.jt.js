async function file_read(args, context) {
  const setName = context.set ?? "prev";
  const filepath = args[0];
  const readFs = context.system.fs_read;
  return main(setName, filepath, readFs);
}
async function main(setName, filepath, readFs) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof filepath !== "string") {
    throw new TypeError("filepath must be string");
  }
  if (readFs === null || typeof readFs !== "object") {
    throw new TypeError("readFs must be object");
  }
  const newContext = {};
  try {
    const [retCode, content] = await readFs.cat(filepath);
    if (retCode != 0) {
      newContext[setName] = "";
      newContext[setName + "_meta"] = content;
      return [retCode, newContext];
    }
    newContext[setName] = content;
    if (filepath.endsWith("json")) {
      newContext[setName + "_meta"] = { json: JSON.parse(content) };
    }
    console.log("nyno_file_read::main", JSON.stringify([retCode, { filepath, ...newContext }]));
    return [retCode, newContext];
  } catch (err) {
    const newContext2 = {};
    newContext2[setName + "_error"] = String(err);
    console.log("nyno_file_read::main_err", JSON.stringify([-1, newContext2]));
    return [-1, newContext2];
  }
}
export {
  file_read,
  main
};
