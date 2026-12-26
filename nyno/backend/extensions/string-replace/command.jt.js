function string_replace(args, context) {
  const original = args[0] ?? "";
  const search = args[1] ?? "";
  const replace = args[2] ?? "";
  const setName = context["set"] ?? "prev";
  return main(setName, original, search, replace);
}
function main(setName, original, search, replace) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof original !== "string") {
    throw new TypeError("original must be string");
  }
  if (typeof search !== "string") {
    throw new TypeError("search must be string");
  }
  if (typeof replace !== "string") {
    throw new TypeError("replace must be string");
  }
  const newContext = {};
  try {
    if (!search) {
      newContext[setName] = original;
      return [1, newContext];
    }
    const result = original.split(search).join(replace);
    newContext[setName] = result;
    return [0, newContext];
  } catch (error) {
    newContext[setName] = null;
    return [-1, newContext];
  }
}
export {
  main,
  string_replace
};
