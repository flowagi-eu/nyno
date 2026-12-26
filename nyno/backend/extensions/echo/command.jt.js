function echo(args, context) {
  let setName = context["set"] ?? "prev";
  return main(setName, args);
}
function main(setName, args) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  const newContext = {};
  if (args.length == 1) {
    newContext[setName] = args[0];
  } else {
    newContext[setName] = args;
  }
  return [0, newContext];
}
export {
  echo,
  main
};
