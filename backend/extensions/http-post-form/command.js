export async function http_post_form(args, context) {
  const url = args[0];
  const body = args[1] ?? null;
  const headers = args[2] ?? {};
  const cookies = args[3] ?? null;

  let setName;
  if ("set_context" in context) setName = context["set_context"];
  else setName = "prev";

  let output = 1;

  context["last_http_method"] = "post_form";

  if (!url) {
    context.http_last_response = null;
    context.http_last_status = null;
    context.http_last_error = "No URL provided";
    return output;
  }

  try {
    // ---- build form body ----
    const formBody =
      body && typeof body === "object"
        ? new URLSearchParams(body).toString()
        : body;

    // ---- build cookie header ----
    let cookieHeader = null;
    if (cookies && typeof cookies === "object") {
      cookieHeader = Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    }

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        ...(cookieHeader ? { cookie: cookieHeader } : {}),
        ...headers,
      },
      body: formBody || null,
    });

    const text = await response.text();

    context[setName] = text;
    context[setName + "_meta"] = {
      http_status: response.status,
      http_error: response.ok ? null : `HTTP error ${response.status}`,
    };

    let json = {};
    if ((context.post_parse_json ?? true) === true) {
      try {
        json = JSON.parse(text);
        context[setName + "_meta"]["json"] = json;
      } catch (err) {
        // ignore
      }
    }

    return 0;
  } catch (err) {
    context[setName] = {
      http_response: "",
      http_status: "",
      http_error: err.message,
    };
    context[setName + "_error"] = { http_error: err.message };
    return -1;
  }
}
