# Nyno 11 ([See also blog post](https://nyno.dev/nyno-v11-the-open-permission-based-streaming-workflow-protocol-engine-for-european-ai-and-more))

## `Derisk AI innovation` by separating code from configuration.
Nyno is a global open protocol to derisk AI innovation.


#### Before Nyno:

```bash
python3 big-python-script-or-project.py
# 1000+ lines 
# of code
# + custom output shape
```
#### After Nyno:

```bash
nyno11 your-workflow.yml 
# 3 specific YAML workflow steps 
# + clean output shape
```

# Clean Output Shape

Every Nyno workflow produces a clean input/output log in one uniform JSON shape:

```yml
{
     "status": "ok",
     "execution": [
         { step },
         { step }
         { step }
     ]
}

```
Each step is fully observable:

```yml
{
    input: {
        args: ["Hi"],
        context: {
            mistral_api_key: "your api key"
            set: "prev"
        }
    },
    output: {
        r: 0,
        c: {
            last_step: "ai-mistral-text",
            prev: "Hello, how can I help?",
            prev_meta: {
                  usage: {}
             }
        }
    }
}
```
Conventional keys like "prev" and "meta" are used to set the previous text value or to set detailed meta information. For custom variable names change the value of the "set" key.

```json
{
  "prev": "Hello, how can I help?",
  "prev_meta": {
    "usage": {}
  }
}
```

---

# Deciding the next node
The **r** value (normally 0) determines the next node. With 0, it simply goes to the first next step. With more sophistated workflows, we can jump to multiple next nodes:

```yml
workflow:
   - id: 1
     step: if
     args:
       - 1
       - is
       - 1
     next: [2,3]
   - id: 2
     step: echo
     args: 
       - Reached node 2
   - id: 3
     step: echo
     args: 
       - Reached Node 3
```

# Get Started Today in 3 Simple Steps

## 1. Install & Test Nyno 11.



#### Quick Start (CLI, zero install):
```bash
git clone https://github.com/flowagi-eu/nyno
cd nyno
echo "alias nyno11=\"node $(realpath scripts/jt/bin/jt.js) $(realpath cli/cli.js)\"" >> ~/.bashrc
echo 'export NYNO_EXTENSION_DIRS="$(realpath backend/extensions),$(realpath ./my-extensions)"' >> ~/.bashrc

source ~/.bashrc
```

Usage:
```bash
nyno11 workflow.yml --permit='http,fs'
```

---


#### Or Run Nyno as  Worker Engine (HTTP, docker/podman):
Download & Run the worker engin
```bash
podman pull docker.io/flowagi/nyno
git clone https://github.com/flowagi-eu/nyno

cd nyno
echo "alias nyno11_fast=\"node $(realpath scripts/jt/bin/jt.js) $(realpath cli/http.js)\"" >> ~/.bashrc

source ~/.bashrc

bash run-container-prod.sh podman # or docker
```

Usage:
```bash
nyno11_fast workflow.yml --permit='http,fs'
```

---






## 2. Run your first Nyno AI Workflow.

```bash
nyno11 first-workflow.yml --permit='http'
```
first-workflow.yml
```yml
workflow:
  - step: ai-mistral-text
    args:
      - whats quantum mechanics
    context:
      api_key: "********"
      model: mistral-large-4

```

---

## 3. Create your first custom step.

my-extensions/your-first-step/command.js:
```js
export function your_first_step(args, context) {
    const markdown = args[0];
    const codeBlock = markdown.split("```")[1];
    const code = codeBlock.substring(codeBlock.indexOf("\n") + 1).trim();

    return [0, { [context.set || "prev"]: code }];
}
```

second-workflow.yml:
```yml
workflow:
  - step: ai-mistral-text
    args:
      - whats quantum mechanics
    context:
      api_key: "********"
      model: mistral-large-4
  - step: your-first-extension
    args:
      - ${prev} # from AI
```

Run:
```bash
nyno11 second-workflow.yml --permit='http'
```

---





# More Questions? 

[Join our community on Reddit](https://reddit.com/r/Nyno) or [reach out directly 🇳🇱](https://www.linkedin.com/in/mj-schermer/).

