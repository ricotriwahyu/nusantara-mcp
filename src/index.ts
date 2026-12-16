#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

const server = createServer({
  timeoutMs: Number(process.env.NUSANTARA_MCP_TIMEOUT_MS) || 10_000,
});

await server.connect(new StdioServerTransport());
// stdout carries the MCP protocol, so diagnostics go to stderr.
console.error('nusantara-mcp running on stdio');
