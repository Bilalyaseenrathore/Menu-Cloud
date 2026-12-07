import axios, { AxiosError } from "axios";

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api").replace(/\/$/, "");

export const api = axios.create({ baseURL: API_BASE_URL, timeout: 10000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("menucloud_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ error?: { code?: string; message?: string; requestId?: string } }>) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("menucloud_token");
      localStorage.removeItem("menucloud_admin");
      window.dispatchEvent(new Event("menucloud:unauthorized"));
    }
    return Promise.reject(error);
  },
);

export function apiError(error: unknown, fallback = "Something went wrong.") {
  if (axios.isAxiosError<{ error?: { message?: string; requestId?: string } }>(error)) {
    const requestId = error.response?.data?.error?.requestId ?? error.response?.headers["x-request-id"];
    if (error.response && error.response.status >= 500) {
      const reference = typeof requestId === "string" ? ` (Reference: ${requestId})` : "";
      return `The server could not complete the request. Please try again.${reference}`;
    }
    const responseMessage = error.response?.data?.error?.message;
    if (responseMessage) return responseMessage;
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") return "The request timed out. Please try again.";
    if (error.code === "ERR_NETWORK" || !error.response) return "Could not reach the server. Check your connection and try again.";
    if (error.response.status === 413) return "The uploaded file exceeds the server's size limit.";
    return fallback;
  }
  return fallback;
}

export function assetUrl(path: string) {
  if (/^(?:https?:\/\/|blob:)/i.test(path)) return path;
  if (/^\/\//.test(path)) return `${window.location.protocol}${path}`;
  if (path.startsWith("/")) return `${window.location.origin}${path}`;
  const base = new URL(API_BASE_URL);
  return new URL(path, `${base.protocol}//${base.host}`).toString();
}
