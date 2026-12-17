
import { randomUUID } from "crypto";
import v8 from "node:v8";
const maxConcurrentProcesses = Math.max(
  1,
  Math.floor(Number(process.env.NYNO_CONCURRENT_PROCESS ?? 6))
);

console.log(JSON.stringify([Date.now(),"info",`Concurrency Limit: ${maxConcurrentProcesses}`]));

const maxHeapMB = v8.getHeapStatistics().heap_size_limit / 1024 / 1024;

const thresholdMB = maxHeapMB * (Number(process.env.NYNO_TASK_MEMORY_THRESHOLD ?? 0.6));

const threshold = Number(process.env.NYNO_SYSTEM_MEMORY_THRESHOLD ?? 0.6);

console.log(JSON.stringify([Date.now(),"info",`V8 max heap: ${Math.round(maxHeapMB)} MB`]));
console.log(JSON.stringify([Date.now(),"info",`Task admission threshold: ${Math.round(thresholdMB)} MB`]));


// Dynamically reduce concurrency based on free system memory.
function getSystemConcurrencyLimit() {
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();

  const freeRatio = freeMemory / totalMemory;

  if (freeRatio >= 0.6) return maxConcurrentProcesses;
  if (freeRatio >= 0.5) return Math.max(2, maxConcurrentProcesses - 1);
  if (freeRatio >= 0.4) return Math.max(2, maxConcurrentProcesses - 2);
  if (freeRatio >= 0.3) return Math.max(2, maxConcurrentProcesses - 3);
  return 2;
}

function canAcceptTask() {
  const { used_heap_size } = v8.getHeapStatistics();
  return used_heap_size < thresholdMB * 1024 * 1024;
}

import os from "node:os";

function canAcceptSystemTask() {
  const totalMemory = os.totalmem();
  const freeMemory = os.freemem();
const threshold = Number(process.env.NYNO_SYSTEM_MEMORY_THRESHOLD ?? 0.6);

  return freeMemory > threshold;
}


console.log(JSON.stringify([Date.now(),"info", `System total memory: ${Math.round(os.totalmem() / 1024 / 1024)} MB`]));
console.log(JSON.stringify([Date.now(),"info", `System memory threshold: ${Math.round(os.totalmem() * threshold / 1024 / 1024)} MB`]));



// Simple protection against more than 6 concurrent workflows
const activeTasksPerTenant = new Map();

function releaseTenantTask(tenantId) {
  const active = activeTasksPerTenant.get(tenantId) || 0;

  if (active <= 1) {
    activeTasksPerTenant.delete(tenantId);
  } else {
    activeTasksPerTenant.set(tenantId, active - 1);
  }
}

/**
 * =========================
 * TASK MANAGER
 * =========================
 */
export function createTaskManager({ runTaskFn }) {
  const tasks = new Map();

  // Automatically delete completed/failed tasks after 20 seconds
  const TASK_TTL = 20 * 1000;

  const cleanupInterval = setInterval(() => {
    const now = Date.now();

    for (const [taskId, task] of tasks.entries()) {
      if (
        task.status !== "pending" &&
        now - task.createdAt >= TASK_TTL
      ) {
        tasks.delete(taskId);
      }
    }
  }, 5000);

  cleanupInterval.unref();

  function createTask(input, ctx, afterFn = null) {
    const tenantId = ctx.tenant_id;

    if (!canAcceptTask()) {
      throw new Error("Memory threshold (v8) exceeded");
    }

    if(!canAcceptSystemTask()) {
      throw new Error("Memory threshold (system) exceeded");
    }


const active = activeTasksPerTenant.get(tenantId) || 0;
    const concurrencyLimit = getSystemConcurrencyLimit();

    if (active >= concurrencyLimit) {
      throw new Error(`Tenant task limit reached (${concurrencyLimit})`);
    }


    activeTasksPerTenant.set(tenantId, active + 1);

    const taskId = randomUUID();

    tasks.set(taskId, {
      tenantId,
      status: "pending",
      result: null,
      createdAt: Date.now(),
    });

    let lastTask;

    Promise.resolve(runTaskFn(taskId, input, ctx))
      .then((result) => {
        lastTask = {
          tenantId,
          status: "done",
          result,
          createdAt: Date.now(),
        };

        tasks.set(taskId, lastTask);
      })
      .catch((err) => {
        lastTask = {
          tenantId,
          status: "error",
          result: err?.message || "unknown error",
          errStr: String(err),
          createdAt: Date.now(),
        };

        tasks.set(taskId, lastTask);
      })
      .finally(async () => {
        try {
          if (afterFn) await afterFn(lastTask);
        } catch (err) {
          console.error("Task afterFn failed:", err);
        } finally {
          releaseTenantTask(tenantId);
        }
      });

    return taskId;
  }

  function getTask(taskId) {
    return tasks.get(taskId) || null;
  }

  function listTasks() {
    return Array.from(tasks.entries()).map(([taskId, t]) => ({
      taskId,
      ...t,
    }));
  }

  function getTasksByTenant(tenantId) {
    return Array.from(tasks.entries())
      .filter(([, task]) => task.tenantId === tenantId)
      .map(([taskId, task]) => ({
        taskId,
        ...task,
      }));
  }

  function deleteTask(taskId) {
    return tasks.delete(taskId);
  }

  return {
    createTask,
    getTask,
    listTasks,
    deleteTask,
    getTasksByTenant,
  };
}

/**
 * =========================
 * ASSERT HELPERS
 * =========================
 */
function stableStringify(obj) {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }

  if (Array.isArray(obj)) {
    return `[${obj.map(stableStringify).join(",")}]`;
  }

  const keys = Object.keys(obj).sort();

  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

function assertJSON(actual, expected, message = "JSON mismatch") {
  const a = stableStringify(actual);
  const e = stableStringify(expected);

  if (a !== e) {
    throw new Error(
      `❌ ASSERT FAILED: ${message}\n\nACTUAL:\n${a}\n\nEXPECTED:\n${e}`
    );
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error("❌ ASSERT FAILED: " + message);
  }
}

/**
 * =========================
 * MOCK TEST (RUN DIRECTLY)
 * =========================
 *
const isDirectRun =
  import.meta.url === `file://${process.argv[1]}` ||
  import.meta.url === Bun.main;

if (isDirectRun) {
  console.log("🧪 Running TaskManager FULL TEST...\n");

  const manager = createTaskManager({
    runTaskFn: async (taskId, input) => {
      console.log("▶ runTaskFn:", taskId, input);

      assert(typeof taskId === "string", "taskId must be string");
      assert(input === "hello world", "input must match");

      await new Promise((r) => setTimeout(r, 500));

      return {
        ok: true,
        echo: input,
      };
    },
  });

  const taskId = manager.createTask("hello world", {
    tenant_id: "test",
  });

  console.log("📌 task created:", taskId);

  assert(typeof taskId === "string", "taskId must be string");

  const interval = setInterval(() => {
    const task = manager.getTask(taskId);

    console.log("📡 poll:", task);

    assert(task, "task must exist");

    assert(
      ["pending", "done", "error"].includes(task.status),
      "invalid status"
    );

    if (task.status === "done") {
      console.log("✅ task completed");

      assertJSON(
        task.result,
        { ok: true, echo: "hello world" },
        "task result mismatch"
      );

      clearInterval(interval);

      console.log("\n🎉 ALL TESTS PASSED");
    }

    if (task.status === "error") {
      clearInterval(interval);
      throw new Error("Task failed unexpectedly");
    }
  }, 200);
}
*/

