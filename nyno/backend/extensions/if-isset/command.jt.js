function nyno_if_isset(args = [], context = {}) {
  const setName = context.set ?? "prev";
  if (!args || args.length < 1) {
    context[`${setName}.usage`] = 'Usage: if_isset "key" or if_isset "key1" "key2" ...';
    return [-1, context];
  }
  return main(setName, args, context);
}
function main(setName, keys, context) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  const newContext = {};
  const allExist = keys.every((key) => key in context);
  return [allExist ? 0 : 1, {}];
}
export {
  nyno_if_isset
};
