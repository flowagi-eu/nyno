#!/usr/bin/env node
async function mistral_normal(args, context) {
  const prompt = args[0];
  const reasoning_effort = args.length > 1 ? args[1] : "";
  const MISTRAL_API_KEY = context.api_key ?? "";
  if (!MISTRAL_API_KEY) {
    return [-1, { error: "Missing context.mistral api_key" }];
  }
  const set_name = context?.set || "prev";
  const system_prompt = context?.system_prompt ?? "";
  const model = context?.model || "mistral-large-4";
  const MISTRAL_JSON_MODE = context?.json_mode === true || context?.json_mode === "true";
  const MISTRAL_TEMPERATURE = context?.temperature ?? null;
  const MISTRAL_K = context?.k ?? null;
  const set_value = context?.set_value ?? "";
  let messages = context?.messages;
  if (typeof messages === "string") {
    try {
      messages = JSON.parse(messages);
    } catch (err) {
      return [-1, {
        error: `Failed to parse context.messages: ${err.message}`
      }];
    }
  }
  if (!Array.isArray(messages)) {
    messages = [];
  }
  const endpoint = context.endpoint ?? "https://api.eu.mistral.ai/v1/chat/completions";
  const line_log = [Date.now(), "info", { config: {
    model,
    set_name,
    endpoint,
    messages_count: messages.length,
    json_mode: MISTRAL_JSON_MODE,
    temperature: MISTRAL_TEMPERATURE,
    k: MISTRAL_K,
    reasoning_effort,
    streaming: true
  } }];
  console.log(JSON.stringify(line_log));
  const system = context.system;
  return main(
    set_name,
    set_value,
    MISTRAL_API_KEY,
    prompt,
    reasoning_effort,
    system_prompt,
    model,
    messages,
    MISTRAL_JSON_MODE,
    MISTRAL_TEMPERATURE,
    MISTRAL_K,
    endpoint,
    system
  );
}
async function main(set_name, set_value, MISTRAL_API_KEY, prompt, reasoning_effort, system_prompt, model, messages, MISTRAL_JSON_MODE, MISTRAL_TEMPERATURE = null, MISTRAL_K = null, endpoint, system) {
  if (typeof set_name !== "string") {
    throw new TypeError("set_name must be string");
  }
  if (typeof set_value !== "string") {
    throw new TypeError("set_value must be string");
  }
  if (typeof MISTRAL_API_KEY !== "string") {
    throw new TypeError("MISTRAL_API_KEY must be string");
  }
  if (typeof prompt !== "string") {
    throw new TypeError("prompt must be string");
  }
  if (typeof reasoning_effort !== "string") {
    throw new TypeError("reasoning_effort must be string");
  }
  if (typeof system_prompt !== "string") {
    throw new TypeError("system_prompt must be string");
  }
  if (typeof model !== "string") {
    throw new TypeError("model must be string");
  }
  if (typeof MISTRAL_JSON_MODE !== "boolean") {
    throw new TypeError("MISTRAL_JSON_MODE must be boolean");
  }
  if (typeof endpoint !== "string") {
    throw new TypeError("endpoint must be string");
  }
  if (system === null || typeof system !== "object") {
    throw new TypeError("system must be object");
  }
  if (MISTRAL_TEMPERATURE !== null) {
    validateNumberBetween(
      { MISTRAL_TEMPERATURE },
      0,
      1
    );
  }
  if (MISTRAL_K !== null) {
    validateNumberBetween(
      { MISTRAL_K },
      0,
      1
    );
  }
  const newContext = {};
  newContext.model = model;
  const error_key = `${set_name}_error`;
  const error_meta_key = `error_meta`;
  newContext[error_meta_key] = {};
  newContext.last_url = endpoint;
  if (messages.length === 0 && system_prompt.length !== 0) {
    const line_log2 = [
      Date.now(),
      "info",
      "Adding system prompt to messages"
    ];
    console.log(JSON.stringify(line_log2));
    messages.push({
      role: "system",
      content: system_prompt
    });
  }
  messages.push({
    role: "user",
    content: prompt
  });
  const line_log = [
    Date.now(),
    "info",
    "Request messages prepared (" + messages.length + ")"
  ];
  console.log(JSON.stringify(line_log));
  const payload = {
    model,
    messages,
    stream: true,
    stream_options: {
      include_usage: true
    }
  };
  if (reasoning_effort.length !== 0) {
    payload.reasoning_effort = reasoning_effort;
  }
  if (MISTRAL_TEMPERATURE !== null) {
    payload.temperature = MISTRAL_TEMPERATURE;
  }
  if (MISTRAL_K !== null) {
    payload.k = MISTRAL_K;
  }
  if (MISTRAL_JSON_MODE) {
    payload.response_format = {
      type: "json_object"
    };
  }
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "authorization": `Bearer ${MISTRAL_API_KEY}`,
        "content-type": "application/json",
        "accept": "text/event-stream"
      },
      body: JSON.stringify(payload)
    });
    {
      const line_log2 = [
        Date.now(),
        "info",
        {
          response: {
            status: response.status,
            ok: response.ok
          }
        }
      ];
      console.log(JSON.stringify(line_log2));
    }
    if (!response.ok) {
      const text = await response.text();
      newContext[error_key] = `API returned HTTP ${response.status}: ${text}`;
      return [1, newContext];
    }
    if (!response.body) {
      throw new Error("Mistral response has no readable body");
    }
    {
      const line_log2 = [
        Date.now(),
        "info",
        "Starting to read stream"
      ];
      console.log(JSON.stringify(line_log2));
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let lastMessage = "";
    let streamFinished = false;
    let finalUsage = null;
    let finishReason = null;
    let chunkCount = 0;
    const streamStartTime = Date.now();
    let elapsedSeconds = 0;
    let lastChunkTime = streamStartTime;
    let liveCompletionTokens = 0;
    let timeToFirstChunk = null;
    async function processSSEEvent(event) {
      const lines = event.split(/\r?\n/);
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data) continue;
        if (data === "[DONE]") {
          {
            const line_log2 = [
              Date.now(),
              "info",
              "Stream completed"
            ];
            console.log(JSON.stringify(line_log2));
          }
          streamFinished = true;
          continue;
        }
        let chunk;
        try {
          chunk = JSON.parse(data);
        } catch (err) {
          {
            const line_log2 = [
              Date.now(),
              "error",
              "Failed to parse stream event"
            ];
            console.log(JSON.stringify(line_log2));
          }
          {
            const line_log2 = [
              Date.now(),
              "error",
              { failed_stream: data }
            ];
            console.log(JSON.stringify(line_log2));
          }
          continue;
        }
        if (chunk?.usage) {
          finalUsage = chunk.usage;
          liveCompletionTokens = chunk.usage.completion_tokens ?? liveCompletionTokens;
          const tokens_per_second = elapsedSeconds > 0 ? Number(
            (liveCompletionTokens / elapsedSeconds).toFixed(2)
          ) : 0;
          {
            const line_log2 = [
              Date.now(),
              "stats",
              {
                prompt_tokens: finalUsage?.prompt_tokens ?? null,
                completion_tokens: finalUsage?.completion_tokens ?? null,
                total_tokens: finalUsage?.total_tokens ?? null,
                tokens_per_second
              }
            ];
            const streamFn = system?.stream_fn;
            if (typeof streamFn === "function") {
              try {
                await streamFn(
                  system.stream_id,
                  line_log2
                );
                return;
              } catch {
              }
            }
            console.log(JSON.stringify(line_log2));
          }
        }
        const choice = chunk?.choices?.[0];
        if (choice?.finish_reason) {
          finishReason = choice.finish_reason;
        }
        const delta = choice?.delta?.content;
        if (delta === void 0 || delta === null) {
          continue;
        }
        let chunkText = "";
        if (typeof delta === "string") {
          chunkText = delta;
        } else if (Array.isArray(delta)) {
          chunkText = delta.filter((item) => item.type === "text").map((item) => item.text ?? "").join("");
        }
        if (!chunkText) continue;
        if (timeToFirstChunk === null) {
          timeToFirstChunk = Date.now() - streamStartTime;
          console.log(JSON.stringify([
            Date.now(),
            "stats",
            {
              time_to_first_chunk_ms: timeToFirstChunk
            }
          ]));
        }
        const now = Date.now();
        chunkCount++;
        lastMessage += chunkText;
        elapsedSeconds = (now - streamStartTime) / 1e3;
        const intervalSeconds = (now - lastChunkTime) / 1e3;
        const averageChunksPerSecond2 = elapsedSeconds > 0 ? chunkCount / elapsedSeconds : 0;
        const instantChunksPerSecond = intervalSeconds > 0 ? 1 / intervalSeconds : 0;
        {
          const line_log2 = [
            Date.now(),
            "chunk",
            chunkText
          ];
          const streamFn = system?.stream_fn;
          if (typeof streamFn === "function") {
            try {
              await streamFn(
                system.stream_id,
                line_log2
              );
            } catch {
              console.log(JSON.stringify(line_log2));
            }
          } else {
            console.log(JSON.stringify(line_log2));
          }
        }
        {
          const log_line = [
            Date.now(),
            "stats",
            {
              chunks_per_second: Number(
                instantChunksPerSecond.toFixed(2)
              ),
              avg_chunks_per_second: Number(
                averageChunksPerSecond2.toFixed(2)
              ),
              chunks_received: chunkCount
            }
          ];
          console.log(JSON.stringify(log_line));
        }
        lastChunkTime = now;
      }
    }
    while (!streamFinished) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, {
        stream: true
      });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      for (const event of events) {
        await processSSEEvent(event);
        if (streamFinished) break;
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      await processSSEEvent(buffer);
    }
    const totalElapsedSeconds = (Date.now() - streamStartTime) / 1e3;
    const averageChunksPerSecond = totalElapsedSeconds > 0 ? chunkCount / totalElapsedSeconds : 0;
    const completionTokens = finalUsage?.completion_tokens ?? null;
    const promptTokens = finalUsage?.prompt_tokens ?? null;
    const totalTokens = finalUsage?.total_tokens ?? null;
    const actualTPS = completionTokens !== null && totalElapsedSeconds > 0 ? completionTokens / totalElapsedSeconds : null;
    {
      const line_log2 = [
        Date.now(),
        "info",
        {
          stats: {
            chunks_received: chunkCount,
            average_chunks_per_second: Number(
              averageChunksPerSecond.toFixed(2)
            ),
            prompt_tokens: promptTokens,
            completion_tokens: completionTokens,
            total_tokens: totalTokens,
            total_elapsed_seconds: Number(
              totalElapsedSeconds.toFixed(2)
            ),
            actual_tokens_per_second: actualTPS !== null ? Number(actualTPS.toFixed(2)) : "UNAVAILABLE",
            finish_reason: finishReason,
            time_to_first_chunk_ms: timeToFirstChunk,
            usage_available: completionTokens !== null
          }
        }
      ];
      console.log(JSON.stringify(line_log2));
    }
    messages.push({
      role: "assistant",
      content: lastMessage
    });
    if (set_value === "MESSAGES") {
      newContext[set_name] = messages;
    } else {
      if (MISTRAL_JSON_MODE) {
        try {
          newContext[set_name] = JSON.parse(lastMessage);
        } catch (err) {
          newContext[error_key] = `Failed to parse JSON response: ${err.message}`;
          return [1, newContext];
        }
      } else {
        newContext[set_name] = lastMessage;
      }
    }
    newContext[`${set_name}_meta`] = {
      streaming: true,
      model,
      usage: finalUsage,
      messages,
      streaming_stats: {
        chunks_received: chunkCount,
        average_chunks_per_second: Number(
          averageChunksPerSecond.toFixed(2)
        ),
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: totalTokens,
        total_elapsed_seconds: Number(
          totalElapsedSeconds.toFixed(2)
        ),
        actual_tokens_per_second: actualTPS !== null ? Number(actualTPS.toFixed(2)) : null
      }
    };
    return [0, newContext];
  } catch (e) {
    newContext[error_key] = `Request error: ${String(e)}`;
    return [1, newContext];
  }
}
function validateNumberBetween(obj, min, max) {
  const [name, value] = Object.entries(obj)[0];
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new TypeError(
      `${name} must be a number between ${min} and ${max}`
    );
  }
}
export {
  main,
  mistral_normal
};
