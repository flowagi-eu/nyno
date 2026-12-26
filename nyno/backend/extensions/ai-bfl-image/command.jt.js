import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
function ai_bfl_image(args, context) {
  const model = context.model ?? "flux-3-image";
  const outputPath = args[0] ?? "";
  const prompt = args[1] ?? "";
  const images = Array.isArray(args[2]) ? args[2] : args[2] ? [args[2]] : [];
  const mode = images.length > 0 ? "edit" : "gen";
  const apiKey = context.api_key ?? "";
  const setName = context["set"] || "prev";
  const aspectRatio = context["aspect_ratio"] == null || context["aspect_ratio"] === "" ? "auto" : String(context["aspect_ratio"]);
  const resolution = context["resolution"] == null || context["resolution"] === "" ? "1k" : String(context["resolution"]);
  let grounding;
  if (model === "flux-3.1-image") {
    grounding = context["grounding"] == null || context["grounding"] === "" ? "auto" : String(context["grounding"]).toLowerCase();
  } else {
    grounding = context["grounding"] ?? true;
    if (grounding === "true") grounding = true;
    if (!grounding) grounding = false;
  }
  const safetyTolerance = context["safety_tolerance"] == null || context["safety_tolerance"] === "" ? -1 : Number(context["safety_tolerance"]);
  const width = context["width"] == null || context["width"] === "" ? -1 : Number(context["width"]);
  const height = context["height"] == null || context["height"] === "" ? -1 : Number(context["height"]);
  const user = context["user"] == null ? "" : String(context["user"]);
  const version = context["version"] == null ? "" : String(context["version"]);
  const pollInterval = Number(process.env.BFL_POLL_INTERVAL || 333);
  const timeout = Number(process.env.BFL_TIMEOUT || 3e5);
  const endpoint = context.endpoint ?? "https://api.eu.bfl.ai/v1";
  return main(
    endpoint,
    model,
    outputPath,
    prompt,
    images,
    mode,
    apiKey,
    setName,
    aspectRatio,
    resolution,
    grounding,
    safetyTolerance,
    width,
    height,
    user,
    version,
    pollInterval,
    timeout,
    context
    // pass context through so log() can reach the stream fn
  );
}
async function main(endpoint, model, outputPath, prompt, images, mode, apiKey, setName, aspectRatio, resolution, grounding, safetyTolerance, width, height, user, version, pollInterval, timeout, context) {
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
  if (typeof mode !== "string") {
    throw new TypeError("mode must be string");
  }
  if (typeof apiKey !== "string") {
    throw new TypeError("apiKey must be string");
  }
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof aspectRatio !== "string") {
    throw new TypeError("aspectRatio must be string");
  }
  if (typeof resolution !== "string") {
    throw new TypeError("resolution must be string");
  }
  if (typeof safetyTolerance !== "number") {
    throw new TypeError("safetyTolerance must be number");
  }
  if (typeof width !== "number") {
    throw new TypeError("width must be number");
  }
  if (typeof height !== "number") {
    throw new TypeError("height must be number");
  }
  if (typeof user !== "string") {
    throw new TypeError("user must be string");
  }
  if (typeof version !== "string") {
    throw new TypeError("version must be string");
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
    const streamFn = context?.system?.stream_fn;
    if (typeof streamFn === "function") {
      try {
        await streamFn(context.system.stream_id, line_log);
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
      mode,
      output_path: outputPath,
      image: null
    };
    return [-1, newContext];
  };
  await log("Starting image operation");
  await log("Mode:", mode);
  await log("Output path:", outputPath);
  await log("Prompt:", prompt);
  await log("Reference images:", images.length);
  await log("Aspect ratio:", aspectRatio);
  await log("Resolution:", resolution);
  await log("Grounding:", grounding);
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
  if (!Array.isArray(images)) {
    return await fail("Images must be an array");
  }
  if (images.length > 10) {
    return await fail("Maximum 10 reference images allowed");
  }
  if (images.some((image) => typeof image !== "string" || !image.trim())) {
    return await fail("Invalid reference image URL");
  }
  if (!Number.isFinite(timeout) || timeout <= 0) {
    return await fail("Invalid timeout value");
  }
  if (!Number.isFinite(pollInterval) || pollInterval <= 0) {
    return await fail("Invalid poll interval");
  }
  if (safetyTolerance !== -1 && (!Number.isInteger(safetyTolerance) || safetyTolerance < 0 || safetyTolerance > 6)) {
    return await fail("Invalid safety tolerance");
  }
  if (width !== -1 && (!Number.isInteger(width) || width <= 0)) {
    return await fail("Invalid width");
  }
  if (height !== -1 && (!Number.isInteger(height) || height <= 0)) {
    return await fail("Invalid height");
  }
  if (width !== -1 && height === -1 || width === -1 && height !== -1) {
    return await fail("Width and height must be supplied together");
  }
  const requestBody = {
    prompt,
    aspect_ratio: aspectRatio,
    resolution,
    grounding
  };
  if (images.length > 0) {
    requestBody.images = images;
  }
  if (safetyTolerance !== -1) {
    requestBody.safety_tolerance = safetyTolerance;
  }
  if (width !== -1 && height !== -1) {
    requestBody.width = width;
    requestBody.height = height;
  }
  if (user !== "") {
    requestBody.user = user;
  }
  if (version !== "") {
    requestBody.version = version;
  }
  await log("Request configuration:", {
    aspect_ratio: requestBody.aspect_ratio,
    resolution: requestBody.resolution,
    grounding: requestBody.grounding,
    image_count: images.length,
    safety_tolerance: requestBody.safety_tolerance ?? "default",
    width: requestBody.width ?? "default",
    height: requestBody.height ?? "default"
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
      return await fail("Generation timed out or image URL missing");
    }
    await log("Downloading generated image");
    const imageResponse = await fetch(json2.sample, {
      signal: controller.signal
    });
    if (!imageResponse.ok) {
      return await fail(
        `Image download failed: HTTP ${imageResponse.status}`,
        imageResponse.status
      );
    }
    const imageBuffer = Buffer.from(
      await imageResponse.arrayBuffer()
    );
    await log("Image downloaded");
    await log("Image size:", `${(imageBuffer.length / 1024).toFixed(2)} KB`);
    await log("Creating output directory:", dirname(outputPath));
    await mkdir(dirname(outputPath), {
      recursive: true
    });
    await log("Writing image to disk:", outputPath);
    await writeFile(outputPath, imageBuffer);
    await log("File successfully saved");
    const elapsed = Number(
      ((Date.now() - startTime) / 1e3).toFixed(2)
    );
    await log("SUCCESS: Image operation completed");
    await log("Total elapsed time:", `${elapsed}s`);
    await log("Output:", outputPath);
    newContext[setName] = outputPath;
    newContext[setName + "_meta"] = {
      mode,
      output_path: outputPath,
      json,
      json2,
      bytes: imageBuffer.length,
      poll_count: pollCount,
      elapsed,
      elapsedPolling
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
  ai_bfl_image,
  main
};
