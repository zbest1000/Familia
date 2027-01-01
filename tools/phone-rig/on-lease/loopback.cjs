// Loaded before the API (node --require). The API listens on every network of its machine, as it must in
// a container. On a leased machine only the machine itself needs it: the app beside it, or the tunnel.
const net = require("node:net");
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  const at = args.indexOf("0.0.0.0");
  if (at >= 0) args[at] = process.env.RIG_LISTEN;
  return listen.apply(this, args);
};
