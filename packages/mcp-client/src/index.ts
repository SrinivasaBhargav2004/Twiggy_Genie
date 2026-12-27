import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export interface McpToolDescriptor {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpToolCallOutcome {
  isError: boolean;
  data: Record<string, unknown>;
  rawText: string;
}

export class TwiggyMcpClient {
  private client: Client;
  private transport: StreamableHTTPClientTransport | null = null;
  private connected = false;

  constructor(
    private readonly serverUrl: string,
    private readonly bearerToken: string,
  ) {
    this.client = new Client({
      name: "twiggy-genie-web-agent",
      version: "1.0.0",
    });
  }

  public async connect(): Promise<void> {
    if (this.connected) {
      return;
    }
    this.transport = new StreamableHTTPClientTransport(new URL(this.serverUrl), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${this.bearerToken}`,
        },
      },
    });
    await this.client.connect(this.transport);
    this.connected = true;
  }

  public async listTools(): Promise<McpToolDescriptor[]> {
    await this.connect();
    const response = await this.client.listTools();
    return response.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema as Record<string, unknown> | undefined,
    }));
  }

  public async callTool(
    name: string,
    args: Record<string, unknown>,
  ): Promise<McpToolCallOutcome> {
    await this.connect();
    const response = await this.client.callTool({
      name,
      arguments: args,
    });
    const contentList = Array.isArray(response.content) ? response.content : [];
    const firstTextBlock = contentList.find(
      (item): item is { type: "text"; text: string } =>
        Boolean(item && typeof item === "object" && "type" in item && item.type === "text" && "text" in item),
    );
    const rawText = firstTextBlock?.text ?? "";
    let data: Record<string, unknown> = {};
    if (response.structuredContent && typeof response.structuredContent === "object") {
      data = response.structuredContent as Record<string, unknown>;
    } else if (rawText) {
      try {
        const parsed = JSON.parse(rawText);
        if (parsed && typeof parsed === "object") {
          data = parsed as Record<string, unknown>;
        } else {
          data = { value: parsed };
        }
      } catch {
        data = { message: rawText };
      }
    }
    return {
      isError: Boolean(response.isError),
      data,
      rawText,
    };
  }

  public async close(): Promise<void> {
    if (this.connected) {
      await this.client.close();
      this.connected = false;
      this.transport = null;
    }
  }
}
