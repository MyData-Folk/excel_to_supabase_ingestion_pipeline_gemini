import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

/**
 * Derives a 32-byte key from APP_MASTER_KEY environment variable
 */
function getEncryptionKey(): Buffer {
    const masterKey = process.env.APP_MASTER_KEY;

    if (!masterKey) {
        throw new Error('APP_MASTER_KEY environment variable is required for encryption');
    }

    if (masterKey.length < 32) {
        throw new Error('APP_MASTER_KEY must be at least 32 characters long');
    }

    // Use SHA-256 to derive a consistent 32-byte key
    return crypto.createHash('sha256').update(masterKey).digest();
}

/**
 * Encrypts a plaintext secret using AES-256-GCM
 * Returns base64-encoded JSON: { iv, authTag, ciphertext }
 */
export function encryptSecret(plaintext: string): string {
    const key = getEncryptionKey();
    const iv = crypto.randomBytes(IV_LENGTH);

    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let ciphertext = cipher.update(plaintext, 'utf8', 'base64');
    ciphertext += cipher.final('base64');

    const authTag = cipher.getAuthTag();

    const encrypted = {
        iv: iv.toString('base64'),
        authTag: authTag.toString('base64'),
        ciphertext
    };

    return Buffer.from(JSON.stringify(encrypted)).toString('base64');
}

/**
 * Decrypts an encrypted secret
 * Expects base64-encoded JSON: { iv, authTag, ciphertext }
 */
export function decryptSecret(encrypted: string): string {
    const key = getEncryptionKey();

    let parsed: { iv: string; authTag: string; ciphertext: string };

    try {
        const jsonStr = Buffer.from(encrypted, 'base64').toString('utf8');
        parsed = JSON.parse(jsonStr);
    } catch (e) {
        throw new Error('Invalid encrypted data format');
    }

    const iv = Buffer.from(parsed.iv, 'base64');
    const authTag = Buffer.from(parsed.authTag, 'base64');
    const ciphertext = parsed.ciphertext;

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let plaintext = decipher.update(ciphertext, 'base64', 'utf8');
    plaintext += decipher.final('utf8');

    return plaintext;
}
