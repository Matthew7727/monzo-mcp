import axios, { type AxiosInstance } from "axios";
import { getAccessToken } from "./auth/token-store.js";

export interface AccountOwner {
  preferred_first_name?: string;
  preferred_name?: string;
  user_id?: string;
}

export interface Account {
  account_number?: string;
  closed?: boolean;
  country_code?: string;
  created: string;
  currency?: string;
  description: string;
  id: string;
  owners?: AccountOwner[];
  payment_details?: {
    local?: {
      account_number?: string;
      sort_code?: string;
    };
  };
  sort_code?: string;
  type?: string;
}

export interface Balance {
  balance: number;
  currency: string;
  local_currency?: string;
  local_exchange_rate?: number;
  local_spend?: number[];
  spend_today: number;
  total_balance: number;
}

export interface MerchantAddress {
  address?: string;
  city?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  postcode?: string;
  region?: string;
}

export interface Merchant {
  address?: MerchantAddress;
  category?: string;
  created?: string;
  emoji?: string;
  group_id?: string;
  id?: string;
  logo?: string;
  metadata?: Record<string, string>;
  name?: string;
  online?: boolean;
}

export interface TransactionCounterparty {
  account_number?: string;
  name?: string;
  preferred_name?: string;
  sort_code?: string;
  user_id?: string;
}

export interface Transaction {
  account_balance?: number;
  amount: number;
  attachments?: unknown[];
  can_add_to_tab?: boolean;
  can_be_excluded_from_breakdown?: boolean;
  can_be_made_subscription?: boolean;
  can_match_transactions_in_categorization?: boolean;
  can_split_the_bill?: boolean;
  categories?: Record<string, number>;
  category?: string;
  counterparty?: TransactionCounterparty;
  created: string;
  currency: string;
  decline_reason?: string;
  dedupe_id?: string;
  description: string;
  fees?: Record<string, number>;
  id: string;
  include_in_spending?: boolean;
  international?: unknown;
  is_load: boolean;
  labels?: string[];
  local_amount?: number;
  local_currency?: string;
  merchant?: Merchant | string | null;
  merchant_feedback_uri?: string;
  metadata: Record<string, string>;
  notes?: string;
  originator?: boolean;
  parent_account_id?: string;
  scheme?: string;
  settled?: string;
  tab?: unknown;
  updated?: string;
  user_id?: string;
}

export interface Pot {
  available_for_bills?: boolean;
  balance: number;
  created: string;
  currency: string;
  current_account_id?: string;
  deleted: boolean;
  goal_amount?: number;
  id: string;
  isa_wrapper?: string;
  lock_type?: string;
  locked?: boolean;
  name: string;
  product_id?: string;
  round_up?: boolean;
  round_up_multiplier?: number;
  style: string;
  type?: string;
  updated: string;
}

interface AccountsResponse {
  accounts: Account[];
}

interface BalanceResponse extends Balance {}

interface TransactionsResponse {
  transactions: Transaction[];
}

interface TransactionResponse {
  transaction: Transaction;
}

interface PotsResponse {
  pots: Pot[];
}

/**
 * All amounts in the Monzo API are in minor units (pennies for GBP). We expose
 * helper functions to convert to/from pounds.
 */
export function pennyToPounds(amount: number): number {
  return amount / 100;
}

export function poundsToPennies(amount: number): number {
  return Math.round(amount * 100);
}

export class MonzoClient {
  private readonly http: AxiosInstance;

  constructor() {
    this.http = axios.create({
      baseURL: "https://api.monzo.com",
    });

    this.http.interceptors.request.use(async (config) => {
      const token = await getAccessToken();
      config.headers = config.headers ?? {};
      (config.headers as Record<string, string>).Authorization = `Bearer ${token}`;
      return config;
    });
  }

  async listAccounts(): Promise<Account[]> {
    const response = await this.http.get<AccountsResponse>("/accounts");
    return response.data.accounts;
  }

  async getBalance(accountId: string): Promise<Balance> {
    const response = await this.http.get<BalanceResponse>("/balance", {
      params: {
        account_id: accountId,
      },
    });

    return response.data;
  }

  async listTransactions(
    accountId: string,
    since?: string,
    before?: string,
    limit?: number
  ): Promise<Transaction[]> {
    const response = await this.http.get<TransactionsResponse>("/transactions", {
      params: {
        account_id: accountId,
        since,
        before,
        limit,
      },
    });

    return response.data.transactions;
  }

  async getTransaction(transactionId: string): Promise<Transaction> {
    const response = await this.http.get<TransactionResponse>(`/transactions/${transactionId}`, {
      params: {
        "expand[]": "merchant",
      },
    });

    return response.data.transaction;
  }

  async annotateTransaction(
    transactionId: string,
    metadata: Record<string, string>
  ): Promise<Transaction> {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(metadata)) {
      params.append(`metadata[${key}]`, value);
    }

    const response = await this.http.patch<TransactionResponse>(
      `/transactions/${transactionId}`,
      params,
      {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
      }
    );

    return response.data.transaction;
  }

  async listPots(accountId: string): Promise<Pot[]> {
    const response = await this.http.get<PotsResponse>("/pots", {
      params: {
        current_account_id: accountId,
      },
    });

    return response.data.pots;
  }

  async depositToPot(
    potId: string,
    sourceAccountId: string,
    amount: number,
    dedupeId: string
  ): Promise<Pot> {
    const params = new URLSearchParams({
      source_account_id: sourceAccountId,
      amount: String(amount),
      dedupe_id: dedupeId,
    });

    const response = await this.http.put<Pot>(`/pots/${potId}/deposit`, params, {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
    });

    return response.data;
  }

  async withdrawFromPot(
    potId: string,
    destinationAccountId: string,
    amount: number,
    dedupeId: string
  ): Promise<Pot> {
    const params = new URLSearchParams({
      destination_account_id: destinationAccountId,
      amount: String(amount),
      dedupe_id: dedupeId,
    });

    const response = await this.http.put<Pot>(`/pots/${potId}/withdraw`, params, {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
    });

    return response.data;
  }
}
