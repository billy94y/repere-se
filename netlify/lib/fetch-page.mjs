// Téléchargement d'une page publique, protégé contre les adresses internes (SSRF).
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

const blocked4 = new net.BlockList();
for (const [ip, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) blocked4.addSubnet(ip, bits, 'ipv4');

const global6 = new net.BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new net.BlockList();
for (const [ip, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]]) blocked6.addSubnet(ip, bits, 'ipv6');

export function isPublicIp(ip) {
  if (net.isIPv4(ip)) return !blocked4.check(ip, 'ipv4');
  if (net.isIPv6(ip)) return global6.check(ip, 'ipv6') && !blocked6.check(ip, 'ipv6');
  return false;
}

export class UserError extends Error {}

// Résolution DNS vérifiée au moment même de la connexion.
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err);
    if (!addresses.length || addresses.some((a) => !isPublicIp(a.address))) {
      return callback(new UserError('Cette adresse ne peut pas être analysée.'));
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

export function parseUrl(input) {
  let url;
  try {
    const text = String(input || '').trim();
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new UserError('Entre une adresse valide, par exemple monsite.ca.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) {
    throw new UserError('Entre une adresse web publique (http ou https, sans port).');
  }
  if (net.isIP(host) ? !isPublicIp(host) : !host.includes('.')) {
    throw new UserError('Cette adresse ne peut pas être analysée.');
  }
  return url;
}

function request(url, signal) {
  const lib = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.get(url, {
      lookup: safeLookup,
      signal,
      agent: false,
      headers: { 'user-agent': 'RepereSEO/1.0 (audit)', accept: 'text/html,*/*', 'accept-encoding': 'gzip, br' },
    }, resolve);
    req.on('error', reject);
  });
}

const MAX_BYTES = 2_000_000;

export async function fetchPage(input, timeout = 8000) {
  let url = parseUrl(input);
  const signal = AbortSignal.timeout(timeout);
  const started = Date.now();

  for (let hop = 0; hop < 5; hop++) {
    const res = await request(url, signal);
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.destroy();
      url = parseUrl(new URL(res.headers.location, url).href);
      continue;
    }
    const encoding = res.headers['content-encoding'];
    const stream =
      encoding === 'gzip' ? res.pipe(zlib.createGunzip()) :
      encoding === 'br' ? res.pipe(zlib.createBrotliDecompress()) : res;
    if (stream !== res) res.on('error', (e) => stream.destroy(e));

    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= MAX_BYTES) break;
    }
    res.destroy();

    const buffer = Buffer.concat(chunks);
    const charset = /charset=["']?([\w-]+)/i.exec(res.headers['content-type'] || '')?.[1] || 'utf-8';
    let body;
    try { body = new TextDecoder(charset).decode(buffer); } catch { body = buffer.toString('utf8'); }

    return { url, status: res.statusCode, headers: res.headers, body, bytes: size, ms: Date.now() - started };
  }
  throw new UserError('Cette page redirige trop de fois.');
}
