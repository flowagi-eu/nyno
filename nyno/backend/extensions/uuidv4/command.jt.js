import crypto from "crypto";
function uuidv4(args = [], context = {}) {
  const setName = context.set ?? "prev";
  return main(setName);
}
function main(setName) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  const uuid = typeof crypto.randomuuid === "function" ? crypto.randomuuid() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === "x" ? r : r & 3 | 8;
    return v.toString(16);
  });
  const newContext = {};
  newContext[setName] = uuid;
  return [0, newContext];
}
export {
  uuidv4
};
