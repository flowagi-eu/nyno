import MarkdownIt from "markdown-it";
const md = new MarkdownIt();
function string_get_first_codeblock(args, context) {
  let markdown = args[0];
  let setName = context["set_context"] ?? "prev";
  let metaName = context["set_meta"] ?? "prev_meta";
  return main(markdown, setName, metaName);
}
function main(markdown, setName, metaName) {
  if (typeof markdown !== "string") {
    throw new TypeError("markdown must be string");
  }
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof metaName !== "string") {
    throw new TypeError("metaName must be string");
  }
  let newContext = {};
  if (!markdown) {
    newContext[setName] = null;
    newContext[metaName] = { type: null, lang: null, count: 0 };
    return [1, newContext];
  }
  try {
    const tokens = md.parse(markdown, {});
    let codeblockCount = 0;
    let firstCodeblock = null;
    let firstCodeblockType = null;
    let firstCodeblockLang = null;
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (token.type === "fence" || token.type === "code_block") {
        codeblockCount++;
        if (firstCodeblock === null) {
          firstCodeblock = token.content;
          if (token.type === "fence") {
            firstCodeblockType = "fenced";
            firstCodeblockLang = token.info ? token.info.trim() : null;
          } else {
            firstCodeblockType = "indented";
            firstCodeblockLang = null;
          }
        }
      }
    }
    newContext[setName] = firstCodeblock;
    newContext[metaName] = {
      type: firstCodeblockType,
      lang: firstCodeblockLang,
      count: codeblockCount
    };
    if (firstCodeblock === null) {
      return [1, newContext];
    }
    return [0, newContext];
  } catch (error) {
    newContext[setName] = null;
    newContext[metaName] = { type: null, lang: null, count: 0 };
    return [-1, newContext];
  }
}
export {
  main,
  string_get_first_codeblock
};
