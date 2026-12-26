#!/usr/bin/env node
import { opper_normal } from "./lib/normal.jt";
async function ai_opper_text(args, context) {
  return opper_normal(args, context);
}
export {
  ai_opper_text
};
