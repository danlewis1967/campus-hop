/**
 * Web Crypto encryption: passphrase -> PBKDF2 -> AES-GCM key. Only ciphertext is stored.
 * The key is never written anywhere and cannot be exported from the browser.
 */
export interface Sealed {
  v: 1;
  salt: string;       // base64
  iv: string;         // base64, new for every save
  iterations: number;
  data: string;       // base64 ciphertext + authentication tag
}

export const ITERATIONS = 600_000;
const AAD = new TextEncoder().encode('campus-hop:v1');

const b64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export interface Vault { key: CryptoKey; salt: string; iterations: number }

async function derive(passphrase: string, salt: string, iterations: number): Promise<Vault> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
  return { key, salt, iterations };
}

export const createVault = (passphrase: string, iterations = ITERATIONS) =>
  derive(passphrase, b64(crypto.getRandomValues(new Uint8Array(16))), iterations);

export async function seal(vault: Vault, value: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: AAD }, vault.key, new TextEncoder().encode(JSON.stringify(value)));
  return { v: 1, salt: vault.salt, iterations: vault.iterations, iv: b64(iv), data: b64(new Uint8Array(data)) };
}

/** Throws if the passphrase is wrong or the data has been tampered with. */
export async function open<T>(passphrase: string, sealed: Sealed): Promise<{ vault: Vault; value: T }> {
  if (sealed?.v !== 1 || !sealed.data) throw new Error('This is not a Campus Hop backup');
  const vault = await derive(passphrase, sealed.salt, sealed.iterations);
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(sealed.iv), additionalData: AAD }, vault.key, unb64(sealed.data));
    return { vault, value: JSON.parse(new TextDecoder().decode(plain)) as T };
  } catch {
    throw new Error('Wrong passphrase');
  }
}
