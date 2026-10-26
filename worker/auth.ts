import bcrypt from "bcryptjs";
import { Env, User } from "./types";

export function maskSecret(secretText: string | null | undefined): string {
  if (!secretText) return "";
  if (secretText.length <= 8) return "••••••••";
  return `${secretText.slice(0, 4)}••••••••${secretText.slice(-4)}`;
}

export function hashPassword(password: string): string {
  const salt = bcrypt.genSaltSync(12);
  return bcrypt.hashSync(password, salt);
}

export function verifyPassword(password: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(password, hash);
  } catch {
    return false;
  }
}

// ====================================================================
// Web Crypto JWT (HMAC-SHA256 / HS256)
// ====================================================================

function base64UrlEncode(str: string): string {
  return btoa(str).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  return atob(base64);
}

export async function createJWT(
  payload: Record<string, any>,
  secret: string,
  expiresInMinutes: number = 60 * 24 * 7 // 7 days
): Promise<string> {
  const header = { alg: "HS256", typ: "JWT" };
  const exp = Math.floor(Date.now() / 1000) + expiresInMinutes * 60;
  const fullPayload = { ...payload, exp };

  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload));
  const dataToSign = `${encodedHeader}.${encodedPayload}`;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret || "fallback_default_secret_key_32_chars!"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(dataToSign));
  const signatureArray = Array.from(new Uint8Array(signature));
  const signatureString = String.fromCharCode(...signatureArray);
  const encodedSignature = base64UrlEncode(signatureString);

  return `${dataToSign}.${encodedSignature}`;
}

export async function decodeJWT(token: string, secret: string): Promise<Record<string, any> | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const dataToVerify = `${encodedHeader}.${encodedPayload}`;

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret || "fallback_default_secret_key_32_chars!"),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const binarySignature = base64UrlDecode(encodedSignature);
    const signatureBytes = new Uint8Array(binarySignature.length);
    for (let i = 0; i < binarySignature.length; i++) {
      signatureBytes[i] = binarySignature.charCodeAt(i);
    }

    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      signatureBytes,
      encoder.encode(dataToVerify)
    );

    if (!isValid) return null;

    const payload = JSON.parse(base64UrlDecode(encodedPayload));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null; // Expired
    }

    return payload;
  } catch {
    return null;
  }
}

export async function getCurrentUser(request: Request, env: Env): Promise<User | null> {
  const authHeader = request.headers.get("Authorization");
  const secretKey = env.SECRET_KEY || "09d25e094faa6ca2556c818166b7a9563b93f7099f6f0f4caa6cf63b88e8d3e7";

  let userId: number | null = null;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7).trim();
    const payload = await decodeJWT(token, secretKey);
    if (payload && payload.sub) {
      userId = parseInt(payload.sub, 10);
    }
  }

  if (userId) {
    const user = await env.DB.prepare("SELECT * FROM users WHERE id = ? AND is_active = 1")
      .bind(userId)
      .first<User>();
    if (user) return user;
  }

  // Fallback to default demo user for seamless local exploration
  const demoUser = await env.DB.prepare("SELECT * FROM users WHERE email = 'demo@freelancefinder.io'")
    .first<User>();
  return demoUser || null;
}
