import { createCtx } from "../../ctxfactory.config.js";
import { flows } from "../../http-server/handlers/flows.js";
import { polling } from "../../http-server/handlers/polling.js";
async function runSubworkflow(workflow, context) {
  const taskId = await startTask(workflow, context);
  console.log("[subworkflow] task started", { taskId });
  const result = await pollTask(taskId);
  return result;
}
async function startTask(workflow, context) {
  const req = { body: { workflow, context } };
  const ctx = await createCtx({ headers: { authorization: process.env.SECRET_NYNO_API_KEY } });
  const taskInfo = await flows(ctx, req);
  return taskInfo[1].taskId;
}
async function pollTask(taskId) {
  const req = { params: { taskId } };
  const ctx = await createCtx({
    headers: {
      authorization: process.env.SECRET_NYNO_API_KEY
    }
  });
  const POLL_INTERVAL_MS = 100;
  const TIMEOUT_MS = 10 * 60 * 1e3;
  const startTime = Date.now();
  while (Date.now() - startTime < TIMEOUT_MS) {
    console.log("[subworkflow] polling", { req });
    const taskInfo = await polling(ctx, req);
    console.log("[subworkflow] polling res", { taskInfo });
    const status = taskInfo[1]?.status;
    if (status !== "pending") {
      return taskInfo[1];
    }
    await new Promise(
      (resolve) => setTimeout(resolve, POLL_INTERVAL_MS)
    );
  }
  throw new Error(
    `Task ${taskId} still pending after ${TIMEOUT_MS / 1e3} seconds`
  );
}
async function subworkflow(args = [], context = {}) {
  const subworkflowObj = args[0];
  const concurrency = context.concurrency ?? 4;
  const subworkflowContext = context.sub_context ?? {};
  const setName = context.set ?? "prev";
  const items = context.for_each && context.for_each.length > 0 ? context.for_each : [context.prev ?? context];
  const res = await main(setName, subworkflowContext, items, concurrency, subworkflowObj);
  return res;
}
async function main(setName, subworkflowContext, items, concurrency, subworkflowObj) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (subworkflowContext === null || typeof subworkflowContext !== "object") {
    throw new TypeError("subworkflowContext must be object");
  }
  if (typeof concurrency !== "number") {
    throw new TypeError("concurrency must be number");
  }
  if (subworkflowObj === null || typeof subworkflowObj !== "object") {
    throw new TypeError("subworkflowObj must be object");
  }
  const workerCount = Math.min(
    Math.max(concurrency, 1),
    10
  );
  const results = new Array(items.length);
  let nextIndex = 0;
  async function worker() {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) {
        return;
      }
      const [, result] = await subworkflowItem(
        items[index],
        subworkflowObj,
        subworkflowContext
      );
      const codeBool = result?.result?.result?.status == "ok";
      let code;
      if (codeBool) code = 0;
      else code = 1;
      results[index] = {
        index,
        code,
        result: result.result
      };
    }
  }
  const workers = Array.from(
    {
      length: Math.min(workerCount, items.length)
    },
    () => worker()
  );
  await Promise.all(workers);
  const newContext = {};
  newContext[setName] = results;
  return [0, newContext];
}
async function subworkflowItem(item, subworkflowObj, subworkflowContext) {
  if (subworkflowObj === null || typeof subworkflowObj !== "object") {
    throw new TypeError("subworkflowObj must be object");
  }
  if (subworkflowContext === null || typeof subworkflowContext !== "object") {
    throw new TypeError("subworkflowContext must be object");
  }
  try {
    if (!("context" in subworkflowObj)) {
      subworkflowObj.context = {};
    }
    for (const key of Object.keys(subworkflowContext)) {
      subworkflowObj.context[key] = JSON.parse(JSON.stringify(subworkflowContext[key]));
    }
    subworkflowObj.context["prev"] = JSON.parse(JSON.stringify(item));
    const result = await executeSubworkflow(
      subworkflowObj
    );
    return [0, { result }];
  } catch (error) {
    return [
      -1,
      {
        error: error instanceof Error ? error.message : String(error)
      }
    ];
  }
}
async function executeSubworkflow(subworkflowObj) {
  const res = await runSubworkflow(subworkflowObj.workflow, subworkflowObj.context);
  return res;
}
export {
  pollTask,
  runSubworkflow,
  startTask,
  subworkflow
};
