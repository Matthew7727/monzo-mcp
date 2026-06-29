import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MonzoClient, pennyToPounds, type Transaction } from "../monzo-client.js";

function formatCurrency(amountInPennies: number, currency: string): string {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
  }).format(pennyToPounds(amountInPennies));
}

function getMerchantLabel(transaction: Transaction): string {
  if (transaction.merchant && typeof transaction.merchant === "object") {
    return transaction.merchant.name ?? transaction.description;
  }

  return transaction.description;
}

export function registerTransactionTools(server: McpServer, client: MonzoClient): void {
  server.tool(
    "list_transactions",
    "List recent transactions for an account",
    {
      account_id: z.string().describe("The account ID to list transactions for"),
      since: z.string().optional().describe("Optional RFC3339/ISO timestamp lower bound"),
      before: z.string().optional().describe("Optional RFC3339/ISO timestamp upper bound"),
      limit: z.number().int().min(1).max(100).optional().describe("Maximum number of transactions to return (default 20)"),
    },
    async ({ account_id, since, before, limit }) => {
      const transactions = await client.listTransactions(account_id, since, before, limit ?? 20);

      if (transactions.length === 0) {
        return {
          content: [{ type: "text", text: "No transactions matched the supplied filters." }],
        };
      }

      const text = transactions
        .map((transaction) => {
          const created = new Date(transaction.created).toISOString();
          const label = getMerchantLabel(transaction);
          const amount = formatCurrency(transaction.amount, transaction.currency);
          return `${created} | ${label} | ${amount} | ${transaction.category ?? "uncategorized"}`;
        })
        .join("\n");

      return {
        content: [{ type: "text", text }],
      };
    }
  );

  server.tool(
    "get_transaction",
    "Get the full details of a specific Monzo transaction",
    {
      transaction_id: z.string().describe("The transaction ID to fetch"),
    },
    async ({ transaction_id }) => {
      const transaction = await client.getTransaction(transaction_id);

      return {
        content: [{ type: "text", text: JSON.stringify(transaction, null, 2) }],
      };
    }
  );

  /**
   * This is an example of a 'write' tool — it mutates data. MCP tools can be
   * read-only or write, and Claude will warn users before calling write tools
   * if the client supports it.
   */
  server.tool(
    "annotate_transaction",
    "Add a note to a transaction's metadata",
    {
      transaction_id: z.string().describe("The transaction ID to annotate"),
      notes: z.string().min(1).describe("The note to add to transaction metadata"),
    },
    async ({ transaction_id, notes }) => {
      const transaction = await client.annotateTransaction(transaction_id, {
        notes,
      });

      return {
        content: [
          {
            type: "text",
            text: `Saved note to ${transaction.id}: ${notes}`,
          },
        ],
      };
    }
  );

  /**
   * Monzo's API doesn't have full-text search, so we fetch a batch and filter
   * locally — a common pattern when wrapping APIs that lack search.
   */
  server.tool(
    "search_transactions",
    "Search transactions by merchant or description text",
    {
      account_id: z.string().describe("The account ID to search"),
      query: z.string().min(1).describe("Case-insensitive text to match"),
      since: z.string().optional().describe("Optional RFC3339/ISO timestamp lower bound"),
      before: z.string().optional().describe("Optional RFC3339/ISO timestamp upper bound"),
    },
    async ({ account_id, query, since, before }) => {
      const transactions = await client.listTransactions(account_id, since, before, 100);
      const needle = query.toLowerCase();
      const matches = transactions.filter((transaction) => {
        const merchantName =
          transaction.merchant && typeof transaction.merchant === "object"
            ? transaction.merchant.name ?? ""
            : "";
        return [transaction.description, merchantName]
          .join(" ")
          .toLowerCase()
          .includes(needle);
      });

      if (matches.length === 0) {
        return {
          content: [{ type: "text", text: `No transactions matched "${query}".` }],
        };
      }

      const text = matches
        .map((transaction) => {
          const created = new Date(transaction.created).toISOString();
          const amount = formatCurrency(transaction.amount, transaction.currency);
          return `${created} | ${getMerchantLabel(transaction)} | ${amount} | ${transaction.id}`;
        })
        .join("\n");

      return {
        content: [{ type: "text", text }],
      };
    }
  );
}
