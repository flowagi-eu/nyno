import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
function ai_bfl_video(args, context) {
  const model = "flux-3.1-video";
  const outputPath = args[0] ?? "";
  const defaultPayload = {
    "prompt": "The wooden fox traveler from image 1 walks across the sunlit harbor pier from image 2, warm light reflecting on the water. Slow tracking shot; use audio 1 as the score.",
    "references": [
      { "type": "image", "url": "https://cdn.sanity.io/images/2gpum2i6/production/36440e8bd0942d2b3c0eca0129e0a5ef90eca8f9-1455x1081.png" },
      { "type": "image", "url": "https://cdn.sanity.io/images/2gpum2i6/production/55a360867b5624514aaa82e4607c522ed615345b-1360x768.png" },
      { "type": "audio", "url": "https://cdn.sanity.io/files/2gpum2i6/production/e1af888c1c430fb3ca558b87917a405cdc555759.mp3" }
    ],
    "aspect_ratio": "16:9",
    "duration": 6
  };
  const payload = args[1] ?? defaultPayload;
  const prompt = payload.prompt ?? "";
  let references = [];
  if (Array.isArray(payload.references)) {
    references = payload.references;
  } else if (payload.references && typeof payload.references === "object") {
    references = [payload.references];
  }
  const aspectRatio = payload.aspect_ratio ?? "16:9";
  const duration = payload.duration != null ? Number(payload.duration) : 6;
  const apiKey = context.api_key ?? "";
  const setName = context["set"] || "prev";
  const pollInterval = Number(process.env.BFL_POLL_INTERVAL || 333);
  const timeout = Number(process.env.BFL_TIMEOUT || 3e5);
  const endpoint = context.endpoint ?? "https://api.eu.bfl.ai/v1";
  return main(
    endpoint,
    model,
    outputPath,
    prompt,
    references,
    aspectRatio,
    duration,
    apiKey,
    setName,
    pollInterval,
    timeout,
    context
    // FIX: pass context through so log() can reach the stream fn
  );
}
async function main(endpoint, model, outputPath, prompt, references, aspectRatio, duration, apiKey, setName, pollInterval, timeout, context) {
  if (typeof endpoint !== "string") {
    throw new TypeError("endpoint must be string");
  }
  if (typeof model !== "string") {
    throw new TypeError("model must be string");
  }
  if (typeof outputPath !== "string") {
    throw new TypeError("outputPath must be string");
  }
  if (typeof prompt !== "string") {
    throw new TypeError("prompt must be string");
  }
  if (typeof aspectRatio !== "string") {
    throw new TypeError("aspectRatio must be string");
  }
  if (typeof duration !== "number") {
    throw new TypeError("duration must be number");
  }
  if (typeof apiKey !== "string") {
    throw new TypeError("apiKey must be string");
  }
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof pollInterval !== "number") {
    throw new TypeError("pollInterval must be number");
  }
  if (typeof timeout !== "number") {
    throw new TypeError("timeout must be number");
  }
  let elapsedPolling;
  const newContext = {};
  newContext.model = model;
  const startTime = Date.now();
  const deadline = startTime + timeout;
  const safeStringify = (value) => {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  };
  const log = async (message, data) => {
    const timestamp = (/* @__PURE__ */ new Date()).toISOString();
    const elapsed = ((Date.now() - startTime) / 1e3).toFixed(2);
    const suffix = data === void 0 ? "" : ` ${typeof data === "string" ? data : safeStringify(data)}`;
    const line_log = [Date.now(), "info", `[BFL ${timestamp}] [+${elapsed}s] ${message}${suffix}`];
    const streamFn = context?.system.stream_fn;
    if (typeof streamFn === "function") {
      try {
        await streamFn(context.system?.stream_id, line_log);
        return;
      } catch {
      }
    } else {
      console.log(JSON.stringify(line_log));
    }
  };
  const fail = async (message, status = -1) => {
    await log(`ERROR: ${message}`);
    newContext[setName] = {
      error: true,
      status,
      message,
      output_path: outputPath,
      video: null
    };
    return [-1, newContext];
  };
  await log("Starting video operation");
  await log("Model:", model);
  await log("Output path:", outputPath);
  await log("Endpoint:", endpoint);
  await log("Prompt:", prompt);
  await log("References count:", references.length);
  await log("Aspect ratio:", aspectRatio);
  await log("Duration:", duration);
  await log("Timeout:", `${timeout / 1e3}s`);
  await log("Poll interval:", `${pollInterval}ms`);
  if (!outputPath || !outputPath.trim()) {
    return await fail("Missing output path");
  }
  if (!prompt || !prompt.trim()) {
    return await fail("Missing prompt");
  }
  if (!apiKey || !apiKey.trim()) {
    return await fail("Missing BFL API key");
  }
  if (!Array.isArray(references)) {
    return await fail("References must be an array");
  }
  if (references.length > 10) {
    return await fail("Maximum 10 references allowed");
  }
  if (references.some(
    (ref) => typeof ref !== "object" || ref === null || typeof ref.type !== "string" || typeof ref.url !== "string" || !ref.url.trim()
  )) {
    return await fail("Invalid reference format: each item must have 'type' and 'url'");
  }
  if (!Number.isFinite(duration) || !Number.isInteger(duration) || duration <= 0) {
    return await fail("Invalid duration (must be a positive integer)");
  }
  if (!aspectRatio || !aspectRatio.trim()) {
    return await fail("Invalid aspect ratio");
  }
  if (!Number.isFinite(timeout) || timeout <= 0) {
    return await fail("Invalid timeout value");
  }
  if (!Number.isFinite(pollInterval) || pollInterval <= 0) {
    return await fail("Invalid poll interval");
  }
  const requestBody = {
    prompt,
    references,
    aspect_ratio: aspectRatio,
    duration
  };
  await log("Request configuration:", {
    aspect_ratio: requestBody.aspect_ratio,
    duration: requestBody.duration,
    reference_count: references.length
  });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    log("TIMEOUT: Aborting operation").catch(() => {
    });
    controller.abort();
  }, timeout);
  try {
    await log("Submitting request to Black Forest Labs");
    const BFL_API_BASE = endpoint + "/" + model;
    newContext.last_url = BFL_API_BASE;
    const response = await fetch(BFL_API_BASE, {
      method: "POST",
      headers: {
        "x-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal
    });
    const startTimeAfterPost = Date.now();
    await log("Submission HTTP status:", response.status);
    const responseText = await response.text();
    if (!response.ok) {
      await log("Submission error response:", responseText);
      return await fail(
        `BFL HTTP ${response.status}: ${responseText}`,
        response.status
      );
    }
    const json = JSON.parse(responseText);
    if (!json.id || !json.polling_url) {
      return await fail("Missing prediction ID or polling URL");
    }
    await log("Request accepted");
    await log("Prediction ID:", json.id);
    await log("Polling URL:", json.polling_url);
    let json2 = null;
    let pollCount = 0;
    await log("Starting polling");
    await log("Maximum polling duration:", `${timeout / 1e3}s`);
    while (Date.now() < deadline) {
      pollCount++;
      const pollResponse = await fetch(json.polling_url, {
        method: "GET",
        headers: {
          "x-key": apiKey
        },
        signal: controller.signal
      });
      if (!pollResponse.ok) {
        return await fail(
          `Polling failed: HTTP ${pollResponse.status}`,
          pollResponse.status
        );
      }
      const pollData = await pollResponse.json();
      await log(`Poll #${pollCount}:`, pollData.status);
      if (pollData.status === "Ready") {
        json2 = pollData.result;
        elapsedPolling = Number(
          ((Date.now() - startTimeAfterPost) / 1e3).toFixed(2)
        );
        await log("Generation completed successfully");
        break;
      }
      if ([
        "Error",
        "Failed",
        "Request Moderated",
        "Content Moderated"
      ].includes(pollData.status)) {
        return await fail(`Generation failed: ${pollData.status}`);
      }
      if (Date.now() >= deadline) {
        break;
      }
      await new Promise(
        (resolve) => setTimeout(
          resolve,
          Math.min(
            pollInterval,
            Math.max(0, deadline - Date.now())
          )
        )
      );
    }
    await log("Total polling attempts:", pollCount);
    if (!json2?.sample) {
      return await fail("Generation timed out or video URL missing");
    }
    await log("Downloading generated video");
    const videoResponse = await fetch(json2.sample, {
      signal: controller.signal
    });
    if (!videoResponse.ok) {
      return await fail(
        `Video download failed: HTTP ${videoResponse.status}`,
        videoResponse.status
      );
    }
    const videoBuffer = Buffer.from(
      await videoResponse.arrayBuffer()
    );
    await log("Video downloaded");
    await log("Video size:", `${(videoBuffer.length / 1024 / 1024).toFixed(2)} MB`);
    await log("Creating output directory:", dirname(outputPath));
    await mkdir(dirname(outputPath), { recursive: true });
    await log("Writing video to disk:", outputPath);
    await writeFile(outputPath, videoBuffer);
    await log("File successfully saved");
    const elapsed = Number(
      ((Date.now() - startTime) / 1e3).toFixed(2)
    );
    await log("SUCCESS: Video operation completed");
    await log("Total elapsed time:", `${elapsed}s`);
    await log("Output:", outputPath);
    newContext[setName] = outputPath;
    newContext[setName + "_meta"] = {
      output_path: outputPath,
      json,
      json2,
      bytes: videoBuffer.length,
      poll_count: pollCount,
      elapsed,
      elapsedPolling,
      aspect_ratio: aspectRatio,
      duration
    };
    return [0, newContext];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await log("EXCEPTION:", message);
    if (controller.signal.aborted) {
      return await fail("Operation timed out");
    }
    return await fail(`BFL error: ${message}`);
  } finally {
    clearTimeout(timeoutId);
    await log("Execution finished; timeout cleared");
  }
}
export {
  ai_bfl_video,
  main
};
