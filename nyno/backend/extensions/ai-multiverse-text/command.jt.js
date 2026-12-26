#!/usr/bin/env node
import { multiverse_normal } from "./lib/normal.jt";
async function ai_multiverse_text(args, context) {
  return multiverse_normal(args, context);
}
export {
  ai_multiverse_text
};
