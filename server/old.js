/*
 * The first address (meshtalk.<account>.workers.dev). Apps already installed still call it, so
 * everything that arrives here goes straight on to the server at the new address.
 */
export { Hub } from './worker.js';   // the class must stay: this Worker was deployed with it

export default {
  fetch(request, env) { return env.NEW.fetch(request); }
};
