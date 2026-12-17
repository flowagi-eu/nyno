import { load,dump} from 'js-yaml';

// custom modules
import { refineNynoObject} from './functions/yaml-to-object-for-nyno1.js';
import { flattenWorkflow } from './functions/nyno-flatten-function.js';
import { traverseFullGraph } from './functions/testing_paths_idea_nyno8.js';
import { processJob, loadAllExtensions } from './worker.js';

/**
 * Run a workflow from a YAML string content.
 */
export async function runYamlString(dirs,yamlObj,customContext=null, streamId=null, streamFn=null, permissionsOverride = null) {


  // 1) text to object
  let obj = refineNynoObject(yamlObj);
  
if (obj.context === undefined || obj.context === null) {
  obj.context = {};
}

  // add custom context like .system
  if(customContext) {
    for(const key of Object.keys(customContext)){
      obj.context[key] = customContext[key];
    }
  }


  // 2) object to flattened object
  let flattenedObj = flattenWorkflow(obj);
const steps = Array.from(new Set(Object.values(flattenedObj.steps).filter(v => typeof v === "string")));


  // these are only for CLI, because otherwise extensions are loaded near instant through singleton
  if(!streamFn) console.log(JSON.stringify([Date.now(), "info",'Loading extensions']));
  
  const FUNCTIONS = await loadAllExtensions(dirs);
  
  // these are only for CLI, because otherwise extensions are loaded near instant through singleton
  if(!streamFn) console.log(JSON.stringify([Date.now(),"success", 'Extensions ('+Object.keys(FUNCTIONS).length+') loaded']));

  // 3) execute flatten object
  const dynamicFunctions = {};
  for(const item of obj.workflow) {
    dynamicFunctions[item.id] = async function(step,args,context) {
	try { 
	
  {
    const line_log = [Date.now(), "info","Starting step "+step];
    if(streamFn) await streamFn(streamId, line_log);
    else console.log(JSON.stringify(line_log));
  }


      if(streamFn) {
        if(!context.system){
	   context.system = {};
	}

        context.system.stream_fn = streamFn;
        context.system.stream_id = streamId;
      }

      const timeStart = Date.now();
          // Normal agentless runner step
        const res = await processJob(FUNCTIONS,step, args,context,permissionsOverride);
        res[1]['last_step'] = step; // special context

const timeEnd = Date.now();
      const time = timeEnd-timeStart;

    {

      let status;
      let text;
      if(res[0] == -1){
          status = 'error';
          text = 'Step '+step+' failed'
      } else {
        status = 'success';
        text = 'Step '+step+' completed';
      }
    const line_log = [Date.now(), status,text];
    
    if(streamFn) await streamFn(streamId, line_log);
    else console.log(JSON.stringify(line_log));
  }

  {
    const line_log = [Date.now(), "step",{ input: {args,context:maskSecrets(context)}, output:res, time, time_meta: {start_ms: timeStart,end_ms:timeEnd}}];
if(streamFn) await streamFn(streamId, line_log);
    else console.log(JSON.stringify(line_log));

  }

	return res; // [retCode,deltaObj]
	} catch(err) {
		console.log('critical error',err);
		return [-1, { error: "critical fn error"}];;
	}
    }
  }     
  

  // 4. actually run the graph
  let workflowResult;
  const startTime = Date.now();
  
const INSECURE_CORE_DEV_MODE = ['1', 'true', 'yes'].includes(process.env.INSECURE_CORE_DEV_MODE);
  let debugStepLog = [];

if(true) {

 // common, 99% 
  try {
    workflowResult = await traverseFullGraph(flattenedObj,dynamicFunctions,debugStepLog,INSECURE_CORE_DEV_MODE);
  } catch(err){
    console.log('critical error',err);
    if(INSECURE_CORE_DEV_MODE){
      return { status:"error_critical", flattenedObj, debugStepLog, execution: {err:String(err)} };
    } else {
      return { status:"error_critical"};
    }
  }
}

 const endTime = Date.now();

  
 // 5. determine result format
  if(flattenedObj.context && "NYNO_ONE_VAR" in flattenedObj.context) {
  	// early return for one var
     //workflowResult = workflowResult.one_var;
     const short = {};
     short[flattenedObj.context.NYNO_ONE_VAR] = workflowResult.one_var;
	return short;
  } else {
     workflowResult = workflowResult.result;
  }



  let status = 'ok';
  // hotfix because forceStop was not reliable
  for(const nodeRes of workflowResult){
    if(nodeRes?.output?.r == -1){
        status = 'error';
    }
  }

  const lastNode = workflowResult[workflowResult.length-1];
  // hotfix is last node is non zero
  if(lastNode?.output?.r !== 0) {
	status = 'error';
  }
  
  const total_time = (endTime - startTime) / 1000;
  const retObj = { status, time: total_time, time_meta: {start_ms: startTime, end_ms: endTime} };
  if(INSECURE_CORE_DEV_MODE && debugStepLog) {
    retObj['debugStepLog'] = debugStepLog;
  }

  const cleanedRetObj = maskSecretsAndDeleteInternal(retObj);


   {
      const line_log = [Date.now(),"success",'Workflow completed successfully in '+total_time+'s'];
      if(streamFn) await streamFn(streamId, line_log,true);
    else console.log(JSON.stringify(line_log));
   }

   {
    const line_log = [Date.now(),"end",{}];
    for(const key of Object.keys(cleanedRetObj)) {
      line_log[2][key] = cleanedRetObj[key];
    }

    if(streamFn) await streamFn(streamId, line_log,true);
    else console.log(JSON.stringify(line_log));

   }

  return cleanedRetObj;
}


function maskSecrets(data, patterns = ["api_", "secret_"]) {

  function walk(obj) {
    if (!obj || typeof obj !== "object") return;

    if (Array.isArray(obj)) {
      for (const item of obj) {
        walk(item);
      }
      return;
    }

    for (const key of Object.keys(obj)) {

      if (patterns.some(pattern => key.includes(pattern))) {
        obj[key] = "**********";
        continue;
      }

      walk(obj[key]);
    }
  }

  walk(data);
  return data;
}

function maskSecretsAndDeleteInternal(data, patterns = ["api_", "secret_"]) {
  const internalKeys = new Set(["system","__renderedKeys", "workflowId", "__n_id"]);

  function walk(obj) {
    if (!obj || typeof obj !== "object") return;

    if (Array.isArray(obj)) {
      for (const item of obj) {
        walk(item);
      }
      return;
    }

    for (const key of Object.keys(obj)) {
      if (internalKeys.has(key)) {
        delete obj[key];
        continue;
      }

      if (patterns.some(pattern => key.includes(pattern))) {
        obj[key] = "**********";
        continue;
      }

      walk(obj[key]);
    }
  }

  walk(data);
  return data;
}


if (import.meta.main) {

  if (process.argv.length !== 3) {
    console.log({
      error: 96,
      src: "cli",
      usage: "bun [script] [dirsJson], YAML must be provided via stdin"
    });
    process.exit(1);
  }

  const dirs = JSON.parse(process.argv[2]);

  let text = "";
  for await (const chunk of process.stdin) {
    text += chunk;
  }

  const yamlObj = load(text);

	const res = await runYamlString(dirs,yamlObj,yamlObj.context ?? {});
	console.log(JSON.stringify(res));
        process.exit(0); // should not be needed but good to keep for forgotten dbClients
}
