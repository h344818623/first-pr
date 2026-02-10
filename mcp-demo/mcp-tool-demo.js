const SERVER_INFO = {
  name: "browser-mcp-demo",
  version: "0.1.0",
};

const TOOL_DEFINITIONS = [
  {
    name: "echo_text",
    description: "Return the input text. Optionally convert to uppercase.",
    inputSchema: {
      type: "object",
      properties: {
        message: {
          type: "string",
          description: "Text to echo back",
        },
        uppercase: {
          type: "boolean",
          description: "When true, return uppercased message",
        },
      },
      required: ["message"],
      additionalProperties: false,
    },
    exampleArgs: {
      message: "hello MCP",
      uppercase: false,
    },
    handler: async (args) => {
      const output = args.uppercase ? args.message.toUpperCase() : args.message;
      return { output };
    },
  },
  {
    name: "sum_numbers",
    description: "Calculate the sum for an array of numbers.",
    inputSchema: {
      type: "object",
      properties: {
        numbers: {
          type: "array",
          minItems: 1,
          items: { type: "number" },
          description: "Input number list",
        },
      },
      required: ["numbers"],
      additionalProperties: false,
    },
    exampleArgs: {
      numbers: [1.5, 2, 6.5],
    },
    handler: async (args) => {
      const sum = args.numbers.reduce((acc, current) => acc + current, 0);
      return { sum };
    },
  },
  {
    name: "get_local_time",
    description: "Return the current time with an optional IANA timezone.",
    inputSchema: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          description: "IANA timezone, for example Asia/Shanghai",
        },
      },
      additionalProperties: false,
    },
    exampleArgs: {
      timezone: "Asia/Shanghai",
    },
    handler: async (args) => {
      const timezone = args.timezone || "UTC";
      let formatted;

      try {
        formatted = new Intl.DateTimeFormat("en-GB", {
          dateStyle: "full",
          timeStyle: "long",
          timeZone: timezone,
        }).format(new Date());
      } catch (error) {
        throw new Error("Invalid timezone: " + timezone);
      }

      return {
        timezone,
        now: formatted,
      };
    },
  },
];

class DemoToolRegistry {
  constructor(definitions) {
    this.toolMap = new Map();
    for (const tool of definitions) {
      this.toolMap.set(tool.name, tool);
    }
  }

  list() {
    return Array.from(this.toolMap.values()).map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    }));
  }

  get(name) {
    return this.toolMap.get(name);
  }
}

class DemoMcpServer {
  constructor(toolRegistry) {
    this.toolRegistry = toolRegistry;
  }

  async handle(request) {
    if (!request || request.jsonrpc !== "2.0") {
      return this.errorResponse(null, -32600, "Invalid Request");
    }

    if (request.method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id: request.id,
        result: {
          tools: this.toolRegistry.list(),
        },
      };
    }

    if (request.method === "tools/call") {
      return this.handleToolCall(request);
    }

    return this.errorResponse(request.id, -32601, "Method not found");
  }

  async handleToolCall(request) {
    const params = request.params || {};
    const toolName = params.name;
    const args = params.arguments;
    const tool = this.toolRegistry.get(toolName);

    if (!tool) {
      return this.errorResponse(request.id, -32001, "Unknown tool: " + toolName);
    }

    const validationErrors = validateBySchema(args, tool.inputSchema, "arguments");
    if (validationErrors.length > 0) {
      return this.errorResponse(request.id, -32602, "Invalid params", {
        errors: validationErrors,
      });
    }

    try {
      const output = await tool.handler(args || {});
      return {
        jsonrpc: "2.0",
        id: request.id,
        result: {
          content: [{ type: "text", text: prettyJson(output) }],
          isError: false,
        },
      };
    } catch (error) {
      return this.errorResponse(request.id, -32000, "Tool execution failed", {
        message: error.message,
      });
    }
  }

  errorResponse(id, code, message, data) {
    const payload = {
      jsonrpc: "2.0",
      id: id === undefined ? null : id,
      error: {
        code,
        message,
      },
    };

    if (data !== undefined) {
      payload.error.data = data;
    }

    return payload;
  }
}

function prettyJson(data) {
  return JSON.stringify(data, null, 2);
}

function getType(value) {
  if (Array.isArray(value)) {
    return "array";
  }
  if (value === null) {
    return "null";
  }
  return typeof value;
}

function validateBySchema(value, schema, path) {
  const errors = [];
  walkAndValidate(value, schema, path, errors);
  return errors;
}

function walkAndValidate(value, schema, path, errors) {
  const expectedType = schema.type;
  const actualType = getType(value);

  if (expectedType !== undefined) {
    const isValidType =
      (expectedType === "object" && actualType === "object") ||
      (expectedType === "array" && actualType === "array") ||
      (expectedType === "string" && actualType === "string") ||
      (expectedType === "number" && actualType === "number" && Number.isFinite(value)) ||
      (expectedType === "integer" && actualType === "number" && Number.isInteger(value)) ||
      (expectedType === "boolean" && actualType === "boolean");

    if (!isValidType) {
      errors.push(path + " should be " + expectedType + ", got " + actualType);
      return;
    }
  }

  if (expectedType === "object") {
    const properties = schema.properties || {};
    const required = schema.required || [];

    for (const key of required) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        errors.push(path + "." + key + " is required");
      }
    }

    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(properties, key)) {
          errors.push(path + "." + key + " is not allowed");
        }
      }
    }

    for (const [key, childSchema] of Object.entries(properties)) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        walkAndValidate(value[key], childSchema, path + "." + key, errors);
      }
    }
  }

  if (expectedType === "array") {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(path + " should contain at least " + schema.minItems + " item(s)");
    }

    if (schema.items) {
      for (let i = 0; i < value.length; i += 1) {
        walkAndValidate(value[i], schema.items, path + "[" + i + "]", errors);
      }
    }
  }
}

function createTransport(server) {
  return async (request) => {
    await new Promise((resolve) => {
      setTimeout(resolve, 220);
    });
    return server.handle(request);
  };
}

const registry = new DemoToolRegistry(TOOL_DEFINITIONS);
const server = new DemoMcpServer(registry);
const transport = createTransport(server);

const serverNameElement = document.getElementById("serverName");
const toolSelectElement = document.getElementById("toolSelect");
const toolDescriptionElement = document.getElementById("toolDescription");
const toolSchemaElement = document.getElementById("toolSchema");
const argsInputElement = document.getElementById("argsInput");
const requestViewElement = document.getElementById("requestView");
const responseViewElement = document.getElementById("responseView");
const loadExampleButton = document.getElementById("loadExampleBtn");
const callToolButton = document.getElementById("callToolBtn");
const clearLogButton = document.getElementById("clearLogBtn");
const eventLogElement = document.getElementById("eventLog");
const callStatusElement = document.getElementById("callStatus");

let requestId = 1;
let cachedTools = [];

function buildRequest(method, params) {
  return {
    jsonrpc: "2.0",
    id: requestId++,
    method,
    params,
  };
}

function setStatus(text, tone) {
  callStatusElement.textContent = text;
  callStatusElement.setAttribute("data-tone", tone || "neutral");
}

function appendLog(label, payload) {
  const item = document.createElement("li");
  const header = document.createElement("div");
  const code = document.createElement("pre");

  header.className = "event-title";
  header.textContent = new Date().toLocaleTimeString() + " - " + label;
  code.className = "code-block";
  code.textContent = prettyJson(payload);

  item.appendChild(header);
  item.appendChild(code);
  eventLogElement.prepend(item);
}

function getSelectedTool() {
  const selectedName = toolSelectElement.value;
  return TOOL_DEFINITIONS.find((tool) => tool.name === selectedName);
}

function renderToolInfo() {
  const tool = getSelectedTool();
  if (!tool) {
    toolDescriptionElement.textContent = "No tool selected";
    toolSchemaElement.textContent = "";
    argsInputElement.value = "{}";
    return;
  }

  toolDescriptionElement.textContent = tool.description;
  toolSchemaElement.textContent = prettyJson(tool.inputSchema);
  argsInputElement.value = prettyJson(tool.exampleArgs || {});
}

function renderCall(request, response) {
  requestViewElement.textContent = prettyJson(request);
  responseViewElement.textContent = prettyJson(response);
}

async function bootstrap() {
  serverNameElement.textContent = SERVER_INFO.name + "@" + SERVER_INFO.version;
  setStatus("loading tools...", "neutral");

  const request = buildRequest("tools/list", {});
  const response = await transport(request);

  appendLog("tools/list request", request);
  appendLog("tools/list response", response);

  if (!response.result || !Array.isArray(response.result.tools)) {
    setStatus("failed to load tools", "error");
    renderCall(request, response);
    return;
  }

  cachedTools = response.result.tools;
  toolSelectElement.innerHTML = "";

  for (const tool of cachedTools) {
    const option = document.createElement("option");
    option.value = tool.name;
    option.textContent = tool.name;
    toolSelectElement.appendChild(option);
  }

  renderToolInfo();
  setStatus("ready", "success");
}

async function handleCallTool() {
  const selectedTool = getSelectedTool();
  if (!selectedTool) {
    setStatus("select a tool first", "error");
    return;
  }

  let parsedArgs;
  try {
    parsedArgs = JSON.parse(argsInputElement.value);
  } catch (error) {
    setStatus("arguments JSON is invalid", "error");
    responseViewElement.textContent = prettyJson({
      error: "Invalid JSON in arguments",
      message: error.message,
    });
    return;
  }

  const request = buildRequest("tools/call", {
    name: selectedTool.name,
    arguments: parsedArgs,
  });

  callToolButton.disabled = true;
  setStatus("calling tool...", "neutral");
  appendLog("tools/call request", request);

  const response = await transport(request);
  appendLog("tools/call response", response);
  renderCall(request, response);

  if (response.error) {
    setStatus("tool call failed", "error");
  } else {
    setStatus("tool call succeeded", "success");
  }

  callToolButton.disabled = false;
}

toolSelectElement.addEventListener("change", renderToolInfo);

loadExampleButton.addEventListener("click", () => {
  const selectedTool = getSelectedTool();
  if (!selectedTool) {
    return;
  }
  argsInputElement.value = prettyJson(selectedTool.exampleArgs || {});
  setStatus("example arguments loaded", "neutral");
});

callToolButton.addEventListener("click", () => {
  handleCallTool();
});

clearLogButton.addEventListener("click", () => {
  eventLogElement.innerHTML = "";
  requestViewElement.textContent = "";
  responseViewElement.textContent = "";
  setStatus("idle", "neutral");
});

bootstrap();
