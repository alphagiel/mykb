// ─────────────────────────────────────────────────────────────────────────
// REQUEST GUARD — Host and Origin checks for the web UI server.
// Stops a website you visit from talking to the server (DNS rebinding and
// cross-site requests). There is no password: if you bind to the network,
// anyone on it who passes these checks can use the server.
// ─────────────────────────────────────────────────────────────────────────
import * as http from 'http';
import * as net from 'net';
import * as os from 'os';

/** True for localhost, 127.x.x.x and ::1. Wildcards (0.0.0.0, ::) are NOT loopback. */
export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1') return true;
  return net.isIPv4(h) && h.startsWith('127.');
}

export interface Guard {
  /** Returns an error message to send with a 403, or null if the request may go on. */
  check(req: http.IncomingMessage): string | null;
}

/** Split "name:port" / "[::1]:port" into a lowercase name and port. Null if it doesn't parse. */
function splitHost(value: string): { name: string; port: string } | null {
  const m = /^(\[[^\]]+\]|[^:\[\]]+)(?::(\d{1,5}))?$/.exec(value.trim().toLowerCase());
  if (!m) return null;
  return { name: m[1].replace(/^\[|\]$/g, ''), port: m[2] ?? '' };
}

export function createGuard(bindHost: string, port: number): Guard {
  const loopbackBind = isLoopbackHost(bindHost);
  const loopbackList = new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);
  const names = new Set<string>();
  if (!loopbackBind) {
    const me = os.hostname().toLowerCase();
    names.add(me);
    names.add(`${me.split('.')[0]}.local`); // Bonjour style: short name + .local
    if (!/^(0\.0\.0\.0|::)$/.test(bindHost)) names.add(bindHost.trim().toLowerCase().replace(/^\[|\]$/g, ''));
  }

  function hostAllowed(value: string): boolean {
    if (loopbackList.has(value.trim().toLowerCase())) return true;
    if (loopbackBind) return false;
    const p = splitHost(value);
    if (!p || p.port !== String(port)) return false;
    // A number can't be a website name, so it can't be a rebinding trick.
    // .local names are Bonjour names (a phone opening the Mac by name). Public DNS doesn't serve them.
    return net.isIP(p.name) !== 0 || names.has(p.name) || /^([a-z0-9-]+\.)+local$/.test(p.name);
  }

  return {
    check(req) {
      const host = req.headers.host;
      if (typeof host !== 'string' || !host || !hostAllowed(host)) return 'forbidden host';
      const origin = req.headers.origin;
      if (origin === undefined) return null;
      if (typeof origin !== 'string') return 'forbidden origin';
      let o: URL;
      try { o = new URL(origin); } catch { return 'forbidden origin'; } // also catches "null"
      if (o.protocol !== 'http:' && o.protocol !== 'https:') return 'forbidden origin';
      const originHost = o.host.toLowerCase(); // URL drops default ports, so the port may be missing
      const sameOrigin = originHost === host.trim().toLowerCase();
      // Bound to loopback: the page may also have been opened under another loopback name.
      const loopbackOrigin = loopbackBind && loopbackList.has(originHost);
      return sameOrigin || loopbackOrigin ? null : 'forbidden origin';
    },
  };
}
