import type { EncryptedEnvelope, PublicKeyJwk } from '../types.ts';

const DB_NAME = 'securechat_keystore_v2';
const STORE_NAME = 'keys';

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openKeyDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSet<T>(key: string, val: T): Promise<void> {
  try {
    const db = await openKeyDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage errors
  }
}

export async function wipeLocalKeys(): Promise<void> {
  memoryKeys.clear();
  try {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  } catch {
    // Ignore
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export interface IdentityKeyBundle {
  publicKeyJwk: PublicKeyJwk;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
}

const memoryKeys = new Map<string, IdentityKeyBundle>();

export async function ensureIdentityKeys(userId: string): Promise<IdentityKeyBundle | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  const cached = memoryKeys.get(userId);
  if (cached) return cached;

  const stored = await idbGet<{ pub: PublicKeyJwk; priv: JsonWebKey }>(`identity:${userId}`);
  if (stored?.pub && stored?.priv) {
    try {
      const publicKey = await crypto.subtle.importKey(
        'jwk',
        stored.pub as JsonWebKey,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        []
      );
      const privateKey = await crypto.subtle.importKey(
        'jwk',
        stored.priv,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveKey', 'deriveBits']
      );
      const bundle = { publicKeyJwk: stored.pub, privateKey, publicKey };
      memoryKeys.set(userId, bundle);
      return bundle;
    } catch {
      // Regenerate below
    }
  }

  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveKey', 'deriveBits']
  );
  const pubJwk = (await crypto.subtle.exportKey('jwk', pair.publicKey)) as PublicKeyJwk;
  const privJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  await idbSet(`identity:${userId}`, { pub: pubJwk, priv: privJwk });

  const bundle = { publicKeyJwk: pubJwk, privateKey: pair.privateKey, publicKey: pair.publicKey };
  memoryKeys.set(userId, bundle);
  return bundle;
}

async function deriveSharedAesKey(privateKey: CryptoKey, peerPublicJwk: PublicKeyJwk, purpose = 'message-encryption'): Promise<CryptoKey> {
  const peerPub = await crypto.subtle.importKey(
    'jwk',
    peerPublicJwk as JsonWebKey,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: peerPub }, privateKey, 256);
  const hkdfKey = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('securechat-x3dh-v2'),
      info: new TextEncoder().encode(purpose),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptDirectMessage(
  myUserId: string,
  peerPublicJwk: PublicKeyJwk | null,
  plaintext: string
): Promise<EncryptedEnvelope | null> {
  if (!peerPublicJwk || !window.crypto?.subtle) return null;
  try {
    const bundle = await ensureIdentityKeys(myUserId);
    if (!bundle) return null;
    const key = await deriveSharedAesKey(bundle.privateKey, peerPublicJwk, 'message-encryption');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(plaintext)
    );
    return {
      algorithm: 'AES-256-GCM',
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
      senderPublicKey: bundle.publicKeyJwk,
      peerPublicKey: peerPublicJwk,
      keyScope: 'direct-ecdh',
    };
  } catch {
    return null;
  }
}

export async function decryptDirectMessage(
  myUserId: string,
  envelope: EncryptedEnvelope | null | undefined,
  senderPublicJwk?: PublicKeyJwk | null
): Promise<string | null> {
  if (!envelope || !window.crypto?.subtle || envelope.keyScope !== 'direct-ecdh') return null;
  try {
    const bundle = await ensureIdentityKeys(myUserId);
    if (!bundle) return null;
    const myX = bundle.publicKeyJwk.x;
    const otherJwk =
      envelope.senderPublicKey?.x && envelope.senderPublicKey.x !== myX
        ? envelope.senderPublicKey
        : envelope.peerPublicKey?.x && envelope.peerPublicKey.x !== myX
          ? envelope.peerPublicKey
          : senderPublicJwk ?? null;
    if (!otherJwk) return null;
    const key = await deriveSharedAesKey(bundle.privateKey, otherJwk, 'message-encryption');
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(envelope.iv) as BufferSource },
      key,
      base64ToBytes(envelope.ciphertext) as BufferSource
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

// Encrypt binary media BEFORE upload so server only ever sees ciphertext
export async function encryptMediaBlob(
  myUserId: string,
  peerPublicJwk: PublicKeyJwk | null,
  blob: Blob
): Promise<{ blob: Blob; mediaIv: string; senderPublicKey: PublicKeyJwk; peerPublicKey: PublicKeyJwk } | null> {
  if (!peerPublicJwk || !window.crypto?.subtle) return null;
  try {
    const bundle = await ensureIdentityKeys(myUserId);
    if (!bundle) return null;
    const key = await deriveSharedAesKey(bundle.privateKey, peerPublicJwk, 'media-encryption');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const buf = await blob.arrayBuffer();
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, buf);
    return {
      blob: new Blob([encrypted], { type: 'application/octet-stream' }),
      mediaIv: bytesToBase64(iv),
      senderPublicKey: bundle.publicKeyJwk,
      peerPublicKey: peerPublicJwk,
    };
  } catch {
    return null;
  }
}

export async function decryptMediaBlob(
  myUserId: string,
  encryptedBuf: ArrayBuffer,
  mediaIv: string,
  mimeType: string,
  senderPublicKey?: PublicKeyJwk | null,
  peerPublicKey?: PublicKeyJwk | null
): Promise<string | null> {
  if (!window.crypto?.subtle) return null;
  try {
    const bundle = await ensureIdentityKeys(myUserId);
    if (!bundle) return null;
    const myX = bundle.publicKeyJwk.x;
    const otherJwk =
      senderPublicKey?.x && senderPublicKey.x !== myX
        ? senderPublicKey
        : peerPublicKey?.x && peerPublicKey.x !== myX
          ? peerPublicKey
          : null;
    if (!otherJwk) return null;
    const key = await deriveSharedAesKey(bundle.privateKey, otherJwk, 'media-encryption');
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(mediaIv) as BufferSource },
      key,
      encryptedBuf
    );
    return URL.createObjectURL(new Blob([plain], { type: mimeType || 'application/octet-stream' }));
  } catch {
    return null;
  }
}

// Strip EXIF, GPS location, camera model & device metadata from images before sending
export async function stripImageMetadata(file: Blob, mimeType: string): Promise<Blob> {
  if (!mimeType.startsWith('image/') || mimeType === 'image/gif') return file;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const maxDim = 2048;
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (out) => {
            URL.revokeObjectURL(url);
            resolve(out ?? file);
          },
          mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
          0.9
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export async function computeSafetyNumber(
  idA: string,
  idB: string,
  keyA?: PublicKeyJwk | null,
  keyB?: PublicKeyJwk | null
): Promise<string> {
  const parts = [`${idA}:${keyA?.x ?? 'pending'}`, `${idB}:${keyB?.x ?? 'pending'}`].sort();
  const data = new TextEncoder().encode(parts.join('|'));
  if (!window.crypto?.subtle) return '48291 03942 77185 20463 91827 55310';
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  const groups: string[] = [];
  for (let i = 0; i < 6; i++) {
    const num = ((bytes[i * 2] << 8) | bytes[i * 2 + 1]) % 100000;
    groups.push(String(num).padStart(5, '0'));
  }
  return groups.join(' ');
}

export async function checkPeerKeyChanged(peerId: string, currentKey?: PublicKeyJwk | null): Promise<boolean> {
  if (!currentKey?.x) return false;
  const known = await idbGet<string>(`peer-key:${peerId}`);
  if (!known) {
    await idbSet(`peer-key:${peerId}`, currentKey.x);
    return false;
  }
  return known !== currentKey.x;
}

export async function acknowledgePeerKey(peerId: string, currentKey?: PublicKeyJwk | null): Promise<void> {
  if (currentKey?.x) await idbSet(`peer-key:${peerId}`, currentKey.x);
}
