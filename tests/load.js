// Load the browser scripts into a Node context (no DOM needed for the core).
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = function load(extra) {
  const ctx = { console, Math, Date, JSON };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const root = path.join(__dirname, '..');
  const files = ['js/engine/physics.js', 'js/engine/drs.js', 'js/core/laws.js', 'js/core/teams.js', 'js/core/field.js', 'js/core/sim.js', 'js/core/rules.js', 'js/core/book.js', 'js/core/match.js'].concat(extra || []);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  return ctx;
};
