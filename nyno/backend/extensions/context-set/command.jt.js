function context_set(args, context) {
  const [key, value] = args;
  return main(key, value);
}
function main(key, value) {
  if (typeof key !== "string") {
    throw new TypeError("key must be string");
  }
  const newContext = {};
  newContext[key] = value;
  return [0, newContext];
}
export {
  context_set
};
