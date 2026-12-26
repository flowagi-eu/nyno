async function system1_uprelic(args, context) {
  const state = args[0]?.state;
  const questions = args[0]?.questions;
  const apiKey = context["uprelic_api_key"] ?? "";
  const model = context["model"] ?? "strom-1.0.7";
  const setName = context["set"] ?? "prev";
  const zdr = context["uprelic_zdr"] ?? false;
  return main(setName, state, questions, apiKey, model, zdr);
}
async function main(setName, state, questions, apiKey, model, zdr) {
  if (typeof setName !== "string") {
    throw new TypeError("setName must be string");
  }
  if (typeof state !== "string") {
    throw new TypeError("state must be string");
  }
  if (typeof apiKey !== "string") {
    throw new TypeError("apiKey must be string");
  }
  if (typeof model !== "string") {
    throw new TypeError("model must be string");
  }
  if (typeof zdr !== "boolean") {
    throw new TypeError("zdr must be boolean");
  }
  let newContext = {};
  let endpoint;
  if (zdr) {
    endpoint = "https://api.uprelic.com/v1/systemone/private";
  } else {
    endpoint = "https://api.uprelic.com/v1/systemone";
  }
  newContext["endpoint"] = endpoint;
  if (!questions || Object.keys(questions).length == 0) {
    newContext["error"] = "No questions specified";
    newContext[setName] = null;
    return [-1, newContext];
  }
  if (!apiKey) {
    newContext["error"] = "No api key specified";
    newContext[setName] = null;
    return [-1, newContext];
  }
  if (!state) {
    newContext["error"] = "No state specified";
    newContext[setName] = null;
    return [1, newContext];
  }
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "authorization": `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model,
        state,
        questions
      })
    });
    const dataraw = await response.text();
    newContext["dataraw"] = dataraw;
    if (!response.ok) {
      newContext["error"] = "response not ok";
      newContext[setName] = null;
      return [-1, newContext];
    }
    const data = JSON.parse(dataraw);
    newContext[setName] = data.answers;
    newContext[setName + "_meta"] = data;
    return [0, newContext];
  } catch (error) {
    newContext[setName] = null;
    return [-1, newContext];
  }
}
export {
  main,
  system1_uprelic
};
