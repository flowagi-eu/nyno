
import { randomUUID } from "node:crypto";
import { normalizePermissions } from '../shared-libs/nyno-engine/lib/worker.js';
import { app } from "../hono.config.js";
import { createCtx } from "../ctxfactory.config.js";
import { runYamlString } from '..//shared-libs/nyno-engine/lib/runYamlString.js';
/**
 * =========================
 * STREAMING
 * =========================
 */

const streamEncoder = new TextEncoder();

const activeStreams = new Map();

/**
 * Send a JSON line to an active stream.
 *
 * @param {string} streamId
 * @param {unknown} data
 * @param {boolean} end - Close stream after sending
 * @returns {boolean}
 */
export function streamLine(streamId, data, end = false) {
  const controller = activeStreams.get(streamId);

  if (!controller) return false;

  try {
    

    if (end) {
      controller.close();
      activeStreams.delete(streamId);
    } else {
      //console.log('streaming',JSON.stringify(data));
      controller.enqueue(
        streamEncoder.encode(JSON.stringify(data) + "\n")
      );
    }

    return true;
  } catch {
    activeStreams.delete(streamId);
    return false;
  }
}

/**
 * =========================
 * POST STREAM ENDPOINT
 * =========================
 */

const NYNO_DIRS = (process.env.NYNO_EXTENSION_DIRS ?? '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

app.post("/stream", async (c) => {
  const streamId = randomUUID();


  // Optional JSON request body
  let body = null;

  try {
    body = await c.req.json();
    //console.log('received stream body',body);
  } catch {}




  // auth very important security

  // 2. Build the request object exactly like your registry routes
  const req = {
    params: c.req.param(),
    query: Object.fromEntries(new URL(c.req.url).searchParams),
    body,
    headers: c.req.header(),
  };

  // 3. AUTH – require authentication (true = auth required)
  //    If your createCtx supports authType, pass it as the 3rd arg (e.g., "jwt", "apiKey")
  const ctx = await createCtx(req, true, null);

//console.log(JSON.stringify([Date.now(),'success','Auth successful']));
//console.log(JSON.stringify([Date.now(),'json',{ctx,req}]));


  if (!ctx) {
    return c.json({ error: "unauthorized" }, 401);
  }






  // NEW: extract per‑request permissions override from the body
  let permissionsOverride = null;

  if (body && Array.isArray(body.permissions)) {
    // import normalizePermissions from worker.js at the top of the file
  console.log('inside if',body.permissions);
    permissionsOverride = normalizePermissions(body.permissions);
    
  }

  let timer;

  const stream = new ReadableStream({
    async start(controller) {
      activeStreams.set(streamId, controller);

      // Initial message
      streamLine(streamId, [Date.now(), 'info', 'Initializing Nyno']);
      
      if(permissionsOverride) {
        streamLine(streamId, [Date.now(), 'success', 'Permissions granted: ' + JSON.stringify(permissionsOverride)]);
      }


      await runYamlString(NYNO_DIRS,body,null,streamId,streamLine,permissionsOverride);

          

      
    },

    cancel() {
      clearInterval(timer);
      activeStreams.delete(streamId);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
});

/**
 * =========================
 * FALLBACK
 * =========================
 */

app.use("*", async (c, next) => {
  await next();
});

app.notFound(async (c) => {
  /*
   * Construct the request directly.
   * No buildReq() helper is needed.
   */
  let body = null;

  try {
    body = await c.req.json();
  } catch {}

  const req = {
    params: c.req.param(),
    query: Object.fromEntries(new URL(c.req.url).searchParams),
    body,
    headers: c.req.header(),
  };

  return c.json(
    {
      error: "not found",
    },
    404
  );
});

/**
 * =========================
 * NO SERVER START
 * =========================
 *
 * The app is exported so the server can be started
 * externally and remain extendable.
 */

export { app };
