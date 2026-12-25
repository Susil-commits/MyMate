import axios from "axios";

const baseURL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL,
  timeout: 20000,
  headers: { "Content-Type": "application/json" },
  withCredentials: true,
  xsrfCookieName: "XSRF-TOKEN",
  xsrfHeaderName: "X-XSRF-TOKEN",
});

// In-memory CSRF token cache so cross-origin SPAs (Vercel -> Render) always have
// the signed HMAC token even when document.cookie cannot read third-party cookies.
let csrfTokenCache = "";
let csrfInflightPromise = null;

export function clearCsrfTokenCache() {
  csrfTokenCache = "";
  csrfInflightPromise = null;
}

const MUTATING_METHODS = new Set(["post", "put", "patch", "delete"]);

function readCsrfCookie() {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/);
  return match && match[1] ? decodeURIComponent(match[1]) : "";
}

export async function ensureCsrfToken(forceRefresh = false) {
  if (!forceRefresh) {
    const cookieTok = readCsrfCookie();
    if (cookieTok) {
      csrfTokenCache = cookieTok;
      return cookieTok;
    }
    if (csrfTokenCache) return csrfTokenCache;
  }

  if (!csrfInflightPromise) {
    csrfInflightPromise = axios
      .get(`${baseURL}/auth/csrf-token`, { withCredentials: true })
      .then((res) => {
        const token = res?.data?.csrfToken || readCsrfCookie() || "";
        if (token) csrfTokenCache = token;
        return token;
      })
      .catch(() => "")
      .finally(() => {
        csrfInflightPromise = null;
      });
  }
  return csrfInflightPromise;
}

api.interceptors.request.use(async (config) => {
  const method = (config.method || "get").toLowerCase();
  if (MUTATING_METHODS.has(method)) {
    const token = await ensureCsrfToken(false);
    if (token) {
      config.headers = config.headers || {};
      config.headers["X-XSRF-TOKEN"] = token;
    }
  }
  return config;
});

let isRedirecting = false;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalConfig = error.config || {};
    const status = error.response?.status;
    const msg = String(error.response?.data?.message || "");

    // Retry once on transient CSRF token mismatch or cold-start missing header
    if (status === 403 && msg.toLowerCase().includes("csrf") && !originalConfig._csrfRetried) {
      originalConfig._csrfRetried = true;
      const freshToken = await ensureCsrfToken(true);
      if (freshToken) {
        originalConfig.headers = originalConfig.headers || {};
        originalConfig.headers["X-XSRF-TOKEN"] = freshToken;
        return api(originalConfig);
      }
    }

    if (status === 401) {
      const isAuthMe = originalConfig.url?.includes("/auth/me");
      if (!isAuthMe && !originalConfig.skipAuthRedirect) {
        window.dispatchEvent(new CustomEvent("unauthorized-error"));

        const path = window.location.pathname;
        const isAuthOrPublicPage =
          path.includes("/login") ||
          path.includes("/register") ||
          path.includes("/forgot-password") ||
          path.includes("/reset-password") ||
          path.includes("/verify-email") ||
          path === "/" ||
          path === "/drivers" ||
          path.startsWith("/drivers/");

        if (!isAuthOrPublicPage && !isRedirecting) {
          isRedirecting = true;
          const login = path.startsWith("/driver")
            ? "/driver/login"
            : path.startsWith("/admin")
            ? "/admin/login"
            : "/user/login";

          setTimeout(() => {
            isRedirecting = false;
            window.location.href = login;
          }, 500);
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;
