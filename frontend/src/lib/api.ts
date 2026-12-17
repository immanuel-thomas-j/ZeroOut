import { supabase } from "./supabase";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api/v1";
const GET_CACHE_TTL_MS = 15_000;
const getCache = new Map<string, { ts: number; data: unknown }>();

export function clearApiCache(): void {
  getCache.clear();
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      headers["Authorization"] = `Bearer ${data.session.access_token}`;
    }
  }
  return headers;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();

  if (method === "GET") {
    const cached = getCache.get(path);
    if (cached && Date.now() - cached.ts < GET_CACHE_TTL_MS) {
      return cached.data as T;
    }
  } else {
    getCache.clear();
  }

  const headers = await getAuthHeaders();

  const doFetch = async (): Promise<Response> => {
    const fetchWithTimeout = async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15_000);
      try {
        return await fetch(`${API_BASE}${path}`, {
          ...options,
          signal: controller.signal,
          headers: {
            ...headers,
            ...(options.headers as Record<string, string> | undefined),
          },
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      return await fetchWithTimeout();
    } catch (err) {
      // Retry once after 1200ms on transient network / cold-start failure for GETs
      if (method === "GET") {
        await new Promise((r) => setTimeout(r, 1200));
        try {
          return await fetchWithTimeout();
        } catch {
          throw new Error(
            "Unable to connect to the ZeroOut intelligence server (timed out after 15s). Please check your backend/Supabase connection and retry."
          );
        }
      }
      throw new Error(
        err instanceof Error && err.message !== "Failed to fetch"
          ? err.message
          : "Unable to reach the ZeroOut intelligence server. Please check your connection and try again."
      );
    }
  };

  let res = await doFetch();

  if (res.status === 401 && supabase) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    if (refreshed.session?.access_token) {
      headers["Authorization"] = `Bearer ${refreshed.session.access_token}`;
      res = await doFetch();
    }
    if (res.status === 401) {
      await supabase.auth.signOut({ scope: "local" });
    }
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      detail = body.detail || body.message || detail;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(detail);
  }

  const data = (await res.json()) as T;
  if (method === "GET") {
    getCache.set(path, { ts: Date.now(), data });
  }
  return data;
}
