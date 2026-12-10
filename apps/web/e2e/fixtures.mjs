import { test as base, expect } from "@playwright/test";

/**
 * Every browser journey that makes Node-side requests (`page.request`) imports `test` from here.
 *
 * Why (GitHub run 48549923758, attempt 5: J68 "apiRequestContext.post: socket hang up"): Playwright sends every
 * `page.request` call of a test worker through ONE process-wide keep-alive agent that never expires idle sockets (Node's
 * Agent ignores the server's `Keep-Alive: timeout=5` hint when the agent itself has no timeout), so a connection opened
 * by one journey is reused by a later one. The preview server closes idle connections after 5 s. J68's first request
 * went out on the socket J64 had left in the pool about 6 s earlier, and the server dropped it without an answer.
 *
 * `Connection: close` makes each Node-side request use its own connection, closed after its response, so nothing is
 * ever pooled and no journey can inherit a connection the server is closing. Browser traffic is unchanged, cookies
 * still come from the page's context, and an explicit `connection` header from a journey wins.
 */
const METHODS = ["fetch", "get", "post", "put", "patch", "delete", "head"];

export const test = base.extend({
  page: async ({ page }, use) => {
    const api = page.request;
    for (const method of METHODS) {
      const original = api[method].bind(api);
      api[method] = (url, options = {}) => original(url, { ...options, headers: { connection: "close", ...(options.headers ?? {}) } });
    }
    await use(page);
  },
});

export { expect };
