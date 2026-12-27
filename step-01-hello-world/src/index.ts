import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";

const SERVER_NAME = "learn-mcp-step-01";
const SERVER_VERSION = "1.0.0";

/**
 * Build a fresh MCP server for a single request.
 *
 * This factory runs once per request, so no tool input, result, or other
 * request data is ever kept in module scope or shared between callers.
 */
function createServer(): McpServer {
	const server = new McpServer(
		{ name: SERVER_NAME, version: SERVER_VERSION },
		{
			instructions:
				"A minimal demo MCP server with two tools: greet returns a friendly greeting for a person's name, and get_time returns the current date and time, optionally in an IANA timezone.",
			// The tool list is fixed at build time, so clients never need to watch for changes.
			capabilities: { tools: { listChanged: false } },
		},
	);

	server.registerTool(
		"greet",
		{
			title: "Greet someone",
			description:
				"Return a friendly greeting for a person. Use when the user asks for a greeting, hello, or welcome message for a specific name.",
			inputSchema: z.object({
				name: z.string().min(1).describe("The name of the person to greet, for example 'Ali'."),
			}),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ name }) => ({
			content: [{ type: "text", text: `Hello, ${name}! Nice to meet you.` }],
		}),
	);

	server.registerTool(
		"get_time",
		{
			title: "Get the current time",
			description:
				"Return the current date and time. Optionally pass an IANA timezone such as 'Asia/Karachi' or 'America/New_York'; without one it uses UTC. Use when the user asks what time or date it is.",
			inputSchema: z.object({
				timezone: z
					.string()
					.min(1)
					.optional()
					.describe("IANA timezone name, for example 'Asia/Karachi'. Omit it to use UTC."),
			}),
			annotations: { readOnlyHint: true, openWorldHint: false },
		},
		async ({ timezone }) => {
			const timeZone = timezone ?? "UTC";
			try {
				const now = new Date();
				const formatted = new Intl.DateTimeFormat("en-GB", {
					timeZone,
					dateStyle: "full",
					timeStyle: "long",
				}).format(now);
				return {
					content: [
						{
							type: "text",
							text: `${formatted} (timezone: ${timeZone}; UTC: ${now.toISOString()})`,
						},
					],
				};
			} catch {
				return {
					content: [
						{
							type: "text",
							text: `Unknown timezone "${timeZone}". Use an IANA timezone name such as "Asia/Karachi" or "America/New_York", or omit it for UTC.`,
						},
					],
					isError: true,
				};
			}
		},
	);

	return server;
}

// Create the handler once when the Worker starts. It holds no request data;
// for every request it calls createServer() to build a fresh McpServer.
const handler = createMcpHandler(createServer);

export default {
	fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		return handler(request, env, ctx);
	},
} satisfies ExportedHandler<Env>;
