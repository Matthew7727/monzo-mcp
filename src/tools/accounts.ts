/**
 * What an MCP tool is: Tools are functions Claude can call. Each tool has a
 * name, a description Claude uses to decide when to call it, and a Zod input
 * schema. When Claude decides to use a tool it sends a `tools/call` request
 * over stdio and the server responds with the result.
 *
 * The stdio transport: MCP servers communicate over stdin/stdout. Claude
 * Desktop (or any MCP client) spawns the server as a child process and writes
 * JSON-RPC messages to its stdin.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MonzoClient, pennyToPounds } from "../monzo-client.js";

function formatCurrency(amountInPennies: number, currency: string): string {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
  }).format(pennyToPounds(amountInPennies));
}

export function registerAccountTools(server: McpServer, client: MonzoClient): void {
  server.tool("list_accounts", "List Monzo accounts available to the user", {}, async () => {
    const accounts = await client.listAccounts();

    if (accounts.length === 0) {
      return {
        content: [{ type: "text", text: "No Monzo accounts were returned." }],
      };
    }

    const text = accounts
      .map(
        (account, index) =>
          `${index + 1}. ${account.description}\n   ID: ${account.id}\n   Created: ${account.created}\n   Type: ${account.type ?? "unknown"}`
      )
      .join("\n\n");

    return {
      content: [{ type: "text", text }],
    };
  });

  server.tool(
    "get_balance",
    "Get the balance for a Monzo account",
    {
      account_id: z.string().describe("The Monzo account ID to inspect"),
    },
    async ({ account_id }) => {
      const balance = await client.getBalance(account_id);
      const text = [
        `Account: ${account_id}`,
        `Available balance: ${formatCurrency(balance.balance, balance.currency)}`,
        `Total balance (including pots): ${formatCurrency(balance.total_balance, balance.currency)}`,
        `Today's spend: ${formatCurrency(balance.spend_today, balance.currency)}`,
      ].join("\n");

      return {
        content: [{ type: "text", text }],
      };
    }
  );
}
