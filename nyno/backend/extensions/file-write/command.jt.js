async function file_write(args, context) {
  console.log("file_write context", context);
  const writeFs = context.system.fs_write;
  const setName = context.set ?? "prev";
  if (!args || args.length < 2) {
    context[`${setName}.error`] = {
      error: "Insufficient arguments. Expected: file_path, content"
    };
    return 1;
  }
  const [filePath, contentRaw] = args;
  let content = contentRaw;
  if (typeof contentRaw === "object") {
    try {
      content = JSON.stringify(contentRaw, null, 2);
    } catch (err) {
      const newContext = {};
      newContext[`${setName}.error`] = {
        error: "Failed to serialize object content: " + err.message
      };
      return [-1, newContext];
    }
  } else if (contentRaw === void 0 || contentRaw === null) {
    content = "";
  } else {
    content = String(contentRaw);
  }
  return main(setName, filePath, content, writeFs);
}
async function main(setName, filePath, content, writeFs) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof filePath !== "string") {
    throw new TypeError("filePath must be string");
  }
  if (typeof content !== "string") {
    throw new TypeError("content must be string");
  }
  if (writeFs === null || typeof writeFs !== "object") {
    throw new TypeError("writeFs must be object");
  }
  const newContext = {};
  try {
    const [retCode, obj] = await writeFs.write(filePath, content);
    newContext[setName] = obj;
    return [retCode, newContext];
  } catch (err) {
    newContext[`${setName}.error`] = { error: err.message };
    return [-1, newContext];
  }
}
export {
  file_write
};
