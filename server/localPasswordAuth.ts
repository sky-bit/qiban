import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
const ALGORITHM = "scrypt";
const KEY_LENGTH = 64;
const COST = 16_384;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;

function deriveKey(password: string, salt: Buffer, keyLength: number, cost: number, blockSize: number, parallelization: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      keyLength,
      { N: cost, r: blockSize, p: parallelization, maxmem: 64 * 1024 * 1024 },
      (error, derivedKey) => {
        if (error) reject(error);
        else resolve(Buffer.from(derivedKey));
      },
    );
  });
}

export function assertAcceptablePassword(password: string): void {
  if (password.length < 10 || password.length > 128) {
    throw new Error("密码长度须为 10 至 128 个字符");
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error("密码须同时包含字母和数字");
  }
}

export async function hashPassword(password: string): Promise<string> {
  assertAcceptablePassword(password);
  return hashPasswordUnchecked(password);
}

/**
 * Used only for the controlled initial backoffice bootstrap secret. The first
 * successful login is forced to rotate this credential through hashPassword.
 */
export async function hashBootstrapPassword(password: string): Promise<string> {
  if (!password || password.length > 128) throw new Error("初始化密码无效");
  return hashPasswordUnchecked(password);
}

async function hashPasswordUnchecked(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveKey(password, salt, KEY_LENGTH, COST, BLOCK_SIZE, PARALLELIZATION);
  return [ALGORITHM, COST, BLOCK_SIZE, PARALLELIZATION, salt.toString("base64"), derived.toString("base64")].join("$");
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, rawCost, rawBlockSize, rawParallelization, encodedSalt, encodedHash] = storedHash.split("$");
  const cost = Number(rawCost);
  const blockSize = Number(rawBlockSize);
  const parallelization = Number(rawParallelization);
  if (
    algorithm !== ALGORITHM ||
    !Number.isInteger(cost) ||
    !Number.isInteger(blockSize) ||
    !Number.isInteger(parallelization) ||
    !encodedSalt ||
    !encodedHash
  ) {
    return false;
  }

  try {
    const expected = Buffer.from(encodedHash, "base64");
    const derived = await deriveKey(password, Buffer.from(encodedSalt, "base64"), expected.length, cost, blockSize, parallelization);
    return expected.length === derived.length && timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}
