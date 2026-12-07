/**
 * Polyfills for Jest/jsdom environment.
 * Runs before the test environment is set up (setupFiles).
 * MSW 2.x requires Fetch API globals (Response, Request, Headers, fetch).
 * Node 18+ has these natively but jsdom may shadow them with undefined.
 */

const { TextEncoder, TextDecoder } = require('util');

Object.defineProperty(global, 'TextEncoder', { value: TextEncoder, writable: true });
Object.defineProperty(global, 'TextDecoder', { value: TextDecoder, writable: true });

// Node 18+ has fetch/Response/Request/Headers globally
// We re-assign them here so jsdom doesn't shadow them later
if (typeof Response !== 'undefined') {
  global.Response = Response;
  global.Request = Request;
  global.Headers = Headers;
  global.fetch = fetch;
}
