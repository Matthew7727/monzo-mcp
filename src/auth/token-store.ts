/**
 * MCP servers run as local processes. Because they don't have a web server,
 * token storage on disk (tokens.json) is the standard approach for personal-use
 * OAuth apps. For a production app you'd use a secrets manager.
 */
import axios from "axios";
import { promises as fs } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface MonzoTokenResponse {
  access_token: string;
  client_id: string;
  expires_in: number;
  refresh_token: string;
  token_type: string;
  user_id: string;
}

const currentFile = fileURLToPath(import.meta.url);
const currentDirectory = dirname(currentFile);
const tokensPath = resolve(currentDirectory, "../../tokens.json");

async function readStoredTokens(): Promise<StoredTokens | null> {
  try {
    const raw = await fs.readFile(tokensPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<StoredTokens>;

    if (!parsed.accessToken || !parsed.refreshToken || typeof parsed.expiresAt !== "number") {
      return null;
    }

    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      expiresAt: parsed.expiresAt,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

async function writeStoredTokens(tokens: StoredTokens): Promise<void> {
  await fs.writeFile(tokensPath, JSON.stringify(tokens, null, 2) + "\n", "utf8");
}

function getEnvTokens(): StoredTokens | null {
  const accessToken = process.env.MONZO_ACCESS_TOKEN?.trim();
  const refreshToken = process.env.MONZO_REFRESH_TOKEN?.trim();

  if (!accessToken || !refreshToken) {
    return null;
  }

  return {
    accessToken,
    refreshToken,
    expiresAt: Date.now() - 1,
  };
}

function getRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

async function refreshAccessToken(refreshToken: string): Promise<StoredTokens> {
  const params = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: getRequiredEnv("MONZO_CLIENT_ID"),
    client_secret: getRequiredEnv("MONZO_CLIENT_SECRET"),
    refresh_token: refreshToken,
  });

  const response = await axios.post<MonzoTokenResponse>(
    "https://api.monzo.com/oauth2/token",
    params,
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
    }
  );

  const nextTokens: StoredTokens = {
    accessToken: response.data.access_token,
    refreshToken: response.data.refresh_token,
    expiresAt: Date.now() + response.data.expires_in * 1000 - 60_000,
  };

  await writeStoredTokens(nextTokens);
  return nextTokens;
}

export async function saveTokens(
  accessToken: string,
  refreshToken: string,
  expiresIn: number
): Promise<void> {
  await writeStoredTokens({
    accessToken,
    refreshToken,
    expiresAt: Date.now() + expiresIn * 1000 - 60_000,
  });
}

export async function getAccessToken(): Promise<string> {
  const storedTokens = (await readStoredTokens()) ?? getEnvTokens();

  if (!storedTokens) {
    throw new Error(
      "No Monzo tokens found. Add MONZO_ACCESS_TOKEN and MONZO_REFRESH_TOKEN to .env, then try again."
    );
  }

  const isTokenFresh = storedTokens.expiresAt === 0 || storedTokens.expiresAt > Date.now();

  if (isTokenFresh) {
    return storedTokens.accessToken;
  }

  const refreshed = await refreshAccessToken(storedTokens.refreshToken);
  return refreshed.accessToken;
}
