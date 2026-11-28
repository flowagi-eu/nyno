export async function http_get(args, context) {
  const url = args[0];
  const headers = args[1] ?? {};

  let output = 1; // default failure

  let setName;
  if("set_context" in context) setName = context['set_context'];
  else setName = 'prev';

  if (!url) {
    context[setName + '.error'] = {"usageerror": "No URL provided" };
    return [output,context];
  }

  try {
    const response = await fetch(url,
      { headers },
);
    const text = await response.text();

    let HTTP_RESPONSE = text;
    let http_status = response.status;
    let http_error = response.ok ? null : `HTTP error ${response.status}`;
    context[setName] = HTTP_RESPONSE;
    context[setName + "_meta"] = { http_status};


    // _meta: try to parse response as json, default false
    let json = {};
    if((context.get_parse_json ?? true) === true) {
      try {
        json = JSON.parse(text);
         context[setName + "_meta"]['json'] = json;
      } catch(err){
        // 
      }
    }


    if(http_error){
	    context[setName + _meta]['http_error'] = http_error;
    }

    output = response.ok ? 0 : 1; // 0 = success, 1 = failure
  } catch (err) {
    let http_error = err.message;
    context[setName + '.error'] = {http_error};
    output = 1;
  }

  return [output,context];
}


/*
// test
let args = ['https://empowerd.dev'];
let context = {};
let output = await nyno_http_get(args,context);
console.log('output',output);
console.log('context',context);

 //*/
