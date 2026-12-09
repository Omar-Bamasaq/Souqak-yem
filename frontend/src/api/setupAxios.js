import axios from "axios";
import { IS_MAINTENANCE } from "../config/maintenance.js";
import { clearCsrfToken, ensureCsrfToken, isApiRequest, retryAfterCsrfFailure } from "./csrf.js";

axios.interceptors.request.use(async (config) => {
  if (IS_MAINTENANCE) {
    console.warn("[Maintenance] Blocking API request:", config.url || config.baseURL || "unknown");
    return Promise.reject(new Error("MAINTENANCE_MODE_ACTIVE"));
  }
  const method = config.method?.toLowerCase();
  if (
    ["post", "put", "patch", "delete"].includes(method) &&
    isApiRequest(config)
  ) {
    config.headers["X-CSRF-Token"] = await ensureCsrfToken();
  }
  return config;
}, (error) => Promise.reject(error));
axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.data?.code === "CSRF_TOKEN_INVALID") {
      const retry = await retryAfterCsrfFailure(error, (config) => axios(config));
      if (retry) return retry;
      clearCsrfToken();
    }
    return Promise.reject(error);
  }
);
