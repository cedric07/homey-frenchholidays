'use strict';

function createSettings(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    store,
    get: (key) => (store.has(key) ? store.get(key) : null),
    set: (key, value) => store.set(key, value),
    unset: (key) => store.delete(key),
  };
}

function silentLogger() {
  const lines = [];
  const fn = (...args) => lines.push(args.join(' '));
  fn.lines = lines;
  return fn;
}

// Replaces global.fetch for the duration of `run`, routing each URL to `handler`.
async function withFetch(handler, run) {
  const previous = global.fetch;
  const calls = [];
  global.fetch = async (url) => {
    calls.push(url);
    return handler(url);
  };
  try {
    return await run(calls);
  } finally {
    global.fetch = previous;
  }
}

function jsonResponse(body) {
  return { ok: true, status: 200, json: async () => body };
}

function textResponse(text) {
  return { ok: true, status: 200, text: async () => text };
}

function errorResponse(status = 500) {
  return { ok: false, status };
}

module.exports = {
  createSettings,
  silentLogger,
  withFetch,
  jsonResponse,
  textResponse,
  errorResponse,
};
