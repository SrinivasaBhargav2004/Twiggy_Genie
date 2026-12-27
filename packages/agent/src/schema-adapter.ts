import { Type, type FunctionDeclaration, type Schema } from "@google/genai";
import type { McpToolDescriptor } from "@twiggy/mcp-client";

function jsonSchemaTypeToGeminiType(rawType: unknown): Type {
  if (rawType === "string") return Type.STRING;
  if (rawType === "number") return Type.NUMBER;
  if (rawType === "integer") return Type.INTEGER;
  if (rawType === "boolean") return Type.BOOLEAN;
  if (rawType === "array") return Type.ARRAY;
  return Type.OBJECT;
}

function convertSchema(node: Record<string, unknown>): Schema {
  const rawType = Array.isArray(node.type)
    ? node.type.find((t) => t !== "null") ?? "string"
    : node.type;
  const geminiType = jsonSchemaTypeToGeminiType(rawType);
  const schema: Schema = {
    type: geminiType,
  };
  if (typeof node.description === "string") {
    schema.description = node.description;
  }
  if (Array.isArray(node.enum) && node.enum.every((item) => typeof item === "string")) {
    schema.enum = node.enum as string[];
  }
  if (geminiType === Type.ARRAY && node.items && typeof node.items === "object") {
    schema.items = convertSchema(node.items as Record<string, unknown>);
  }
  if (geminiType === Type.OBJECT && node.properties && typeof node.properties === "object") {
    const convertedProps: Record<string, Schema> = {};
    for (const [key, propVal] of Object.entries(node.properties as Record<string, unknown>)) {
      if (propVal && typeof propVal === "object") {
        convertedProps[key] = convertSchema(propVal as Record<string, unknown>);
      }
    }
    schema.properties = convertedProps;
    if (Array.isArray(node.required) && node.required.length > 0) {
      schema.required = node.required.filter((item): item is string => typeof item === "string");
    }
  }
  return schema;
}

export function mcpToolsToGeminiDeclarations(tools: McpToolDescriptor[]): FunctionDeclaration[] {
  return tools.map((tool) => {
    const rawInput = tool.inputSchema ?? { type: "object", properties: {} };
    const properties =
      rawInput.properties && typeof rawInput.properties === "object"
        ? (rawInput.properties as Record<string, unknown>)
        : {};
    const hasProps = Object.keys(properties).length > 0;
    return {
      name: tool.name,
      description: tool.description ?? `Execute ${tool.name}`,
      ...(hasProps ? { parameters: convertSchema(rawInput) } : {}),
    };
  });
}
