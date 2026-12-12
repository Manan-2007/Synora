/* Sealing for the relay link: AES-256-GCM with a key derived (HKDF-SHA256)
   from the shared secret. Used by both ends, relay/relay.mjs and
   server/chalkpad.js, so they can't drift apart.

   A sealed message is base64(iv[12] | tag[16] | ciphertext). `aad` ties it
   to its place in the exchange ("req:<time>" / "res:<time>"), so a reply
   can't be swapped for another request's, and any change to the bytes
   makes open() throw. Tunnels such as ngrok end the TLS connection at
   their own servers; this keeps what passes through unreadable. */

import crypto from "node:crypto";

const key = (secret) => Buffer.from(crypto.hkdfSync("sha256", String(secret), "synora-relay:v1", "aes-256-gcm", 32));

export function seal(secret, value, aad) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(secret), iv);
  c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}

export function open(secret, sealed, aad) {
  const buf = Buffer.from(String(sealed), "base64");
  if (buf.length < 29) throw new Error("sealed message too short");
  const d = crypto.createDecipheriv("aes-256-gcm", key(secret), buf.subarray(0, 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8"));
}
