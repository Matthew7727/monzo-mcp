import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MonzoClient, pennyToPounds, poundsToPennies } from "../monzo-client.js";

function formatCurrency(amountInPennies: number, currency: string): string {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
  }).format(pennyToPounds(amountInPennies));
}

export function registerPotTools(server: McpServer, client: MonzoClient): void {
  server.tool(
    "list_pots",
    "List Monzo pots linked to an account",
    {
      account_id: z.string().describe("The account ID whose pots should be listed"),
    },
    async ({ account_id }) => {
      const pots = await client.listPots(account_id);

      if (pots.length === 0) {
        return {
          content: [{ type: "text", text: "No pots were returned for that account." }],
        };
      }

      const text = pots
        .map(
          (pot) =>
            `${pot.name} | Balance: ${formatCurrency(pot.balance, pot.currency)} | Deleted: ${pot.deleted ? "yes" : "no"}`
        )
        .join("\n");

      return {
        content: [{ type: "text", text }],
      };
    }
  );

  /**
   * dedupe_id prevents duplicate transfers if the tool is called twice with the
   * same intent. We generate a UUID each time since each call is intentional —
   * but in a retry scenario you'd want to pass a stable ID.
   */
  server.tool(
    "deposit_to_pot",
    "Move money from an account into a Monzo pot",
    {
      pot_id: z.string().describe("The pot ID to deposit into"),
      account_id: z.string().describe("The source account ID"),
      amount_pounds: z.number().positive().describe("Amount to deposit in pounds, for example 12.34"),
    },
    async ({ pot_id, account_id, amount_pounds }) => {
      const amount = poundsToPennies(amount_pounds);
      const pot = await client.depositToPot(pot_id, account_id, amount, randomUUID());

      return {
        content: [
          {
            type: "text",
            text: `Deposited ${formatCurrency(amount, pot.currency)} into ${pot.name}. Updated balance: ${formatCurrency(pot.balance, pot.currency)}`,
          },
        ],
      };
    }
  );

  server.tool(
    "withdraw_from_pot",
    "Move money from a Monzo pot back into an account",
    {
      pot_id: z.string().describe("The pot ID to withdraw from"),
      account_id: z.string().describe("The destination account ID"),
      amount_pounds: z.number().positive().describe("Amount to withdraw in pounds, for example 12.34"),
    },
    async ({ pot_id, account_id, amount_pounds }) => {
      const amount = poundsToPennies(amount_pounds);
      const pot = await client.withdrawFromPot(pot_id, account_id, amount, randomUUID());

      return {
        content: [
          {
            type: "text",
            text: `Withdrew ${formatCurrency(amount, pot.currency)} from ${pot.name}. Updated balance: ${formatCurrency(pot.balance, pot.currency)}`,
          },
        ],
      };
    }
  );
}
