#!/usr/bin/env node
import { mistral_normal } from "./lib/normal.jt";
async function ai_mistral_text(args, context) {
  return mistral_normal(args, context);
}
export {
  ai_mistral_text
};
