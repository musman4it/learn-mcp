import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";
import { z } from "zod";

const MCP_URL = "https://example.com/mcp";
const PROTOCOL_VERSION = "2026-07-28";
const CLIENT_META = {
	"io.modelcontextprotocol/protocolVersion": PROTOCOL_VERSION,
	"io.modelcontextprotocol/clientCapabilities": {},
	"io.modelcontextprotocol/clientInfo": {
		name: "step-01-vitest",
		version: "1.0.0",
	},
};

const JsonRpcResponseSchema = z.object({
	jsonrpc: z.literal("2.0"),
	id: z.union([z.number(), z.string()]),
	result: z
		.object({
			content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
			isError: z.boolean().optional(),
			tools: z.array(z.object({ name: z.string(), description: z.string().optional() })).optional(),
		})
		.optional(),
	error: z.object({ code: z.number(), message: z.string() }).optional(),
});
type JsonRpcResponse = z.infer<typeof JsonRpcResponseSchema>;

const ToolArgumentsSchema = z.object({
	name: z.string().optional(),
	timezone: z.string().optional(),
});
type ToolArguments = z.infer<typeof ToolArgumentsSchema>;

type McpRequestParams = {
	name?: string;
	arguments?: ToolArguments;
};

/** Send one stateless MCP request (2026-07-28 revision: no initialize handshake). */
async function postMcp(method: string, params: McpRequestParams, id: number): Promise<Response> {
	const headers = new Headers({
		"Content-Type": "application/json",
		Accept: "application/json, text/event-stream",
		"MCP-Protocol-Version": PROTOCOL_VERSION,
		"Mcp-Method": method,
	});
	if (method === "tools/call" && typeof params.name === "string") {
		headers.set("Mcp-Name", params.name);
	}

	return exports.default.fetch(MCP_URL, {
		method: "POST",
		headers,
		body: JSON.stringify({
			jsonrpc: "2.0",
			id,
			method,
			params: { ...params, _meta: CLIENT_META },
		}),
	});
}

/** Read a JSON-RPC response that may arrive as JSON or as a server-sent event. */
async function readRpc(response: Response): Promise<JsonRpcResponse> {
	const text = await response.text();
	const contentType = response.headers.get("content-type") ?? "";
	let payload = text;
	if (contentType.includes("text/event-stream")) {
		const events = text.split(/\r?\n/).filter((line) => line.startsWith("data:"));
		const last = events.at(-1);
		if (last === undefined) {
			throw new Error(`No data event in SSE response: ${text}`);
		}
		payload = last.slice(5).trim();
	}
	const parsed: unknown = JSON.parse(payload);
	return JsonRpcResponseSchema.parse(parsed);
}

async function callTool(name: string, args: ToolArguments, id: number): Promise<JsonRpcResponse> {
	const response = await postMcp("tools/call", { name, arguments: args }, id);
	expect(response.status).toBe(200);
	return readRpc(response);
}

function textOf(rpc: JsonRpcResponse): string {
	return (rpc.result?.content ?? []).map((item) => item.text ?? "").join("");
}

describe("learn-mcp-step-01 MCP server", () => {
	it("lists the greet and get_time tools", async () => {
		const response = await postMcp("tools/list", {}, 1);
		expect(response.status).toBe(200);

		const rpc = await readRpc(response);
		expect(rpc.error).toBeUndefined();
		const tools = rpc.result?.tools ?? [];
		expect(tools.map((tool) => tool.name).sort()).toEqual(["get_time", "greet"]);
		for (const tool of tools) {
			expect(tool.description?.length ?? 0).toBeGreaterThan(20);
		}
	});

	it("greets the name it is given", async () => {
		const rpc = await callTool("greet", { name: "Ajwa" }, 2);
		expect(rpc.error).toBeUndefined();
		expect(rpc.result?.isError).toBeFalsy();
		expect(textOf(rpc)).toBe("Hello, Ajwa! Nice to meet you.");
	});

	it("returns the time in a requested IANA timezone and rejects unknown ones", async () => {
		const karachi = await callTool("get_time", { timezone: "Asia/Karachi" }, 3);
		expect(karachi.result?.isError).toBeFalsy();
		expect(textOf(karachi)).toContain("timezone: Asia/Karachi");

		const utc = await callTool("get_time", {}, 4);
		expect(utc.result?.isError).toBeFalsy();
		expect(textOf(utc)).toContain("timezone: UTC");

		const bogus = await callTool("get_time", { timezone: "Mars/Olympus_Mons" }, 5);
		expect(bogus.result?.isError).toBe(true);
		expect(textOf(bogus)).toContain("Unknown timezone");
	});

	it("keeps 20 concurrent greet calls separate (stateless per-request server)", async () => {
		const names = Array.from({ length: 20 }, (_, index) => `User-${index + 1}`);

		const responses = await Promise.all(
			names.map((name, index) =>
				postMcp("tools/call", { name: "greet", arguments: { name } }, index + 1),
			),
		);
		expect(responses.every((response) => response.status === 200)).toBe(true);

		const rpcs = await Promise.all(responses.map(readRpc));
		const expectedTexts = new Set(names.map((name) => `Hello, ${name}! Nice to meet you.`));
		const receivedTexts = new Set<string>();

		rpcs.forEach((rpc, index) => {
			expect(rpc.error).toBeUndefined();
			expect(rpc.result?.isError).toBeFalsy();
			const text = textOf(rpc);
			// Each response must carry its own caller's name and exact greeting.
			expect(text).toBe(`Hello, ${names[index]}! Nice to meet you.`);
			receivedTexts.add(text);
		});

		// All 20 responses are distinct: no caller received another caller's data.
		expect(receivedTexts.size).toBe(names.length);
		expect(receivedTexts).toEqual(expectedTexts);
	});
});
