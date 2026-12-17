import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * FieldEncryptionService
 *
 * Implements AES-256-GCM authenticated encryption for sensitive healthcare records (PHI / PII).
 *
 * Security guarantees:
 * - Dedicated ENCRYPTION_KEY independent of JWT_SECRET (never falls back to JWT_SECRET)
 * - Mandatory ENCRYPTION_KEY in production and staging (minimum 32 characters)
 * - Fail-closed on encryption errors (never silently returns plaintext)
 * - Versioned ciphertext format: "enc:v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>"
 * - Controlled key rotation via optional ENCRYPTION_KEY_PREVIOUS
 */
@Injectable()
export class FieldEncryptionService {
  private readonly logger = new Logger(FieldEncryptionService.name);
  private readonly algorithm = 'aes-256-gcm';
  private readonly key: Buffer;
  private readonly previousKey: Buffer | null;

  constructor(private readonly configService: ConfigService) {
    const primarySecret = this.configService.get<string>('ENCRYPTION_KEY')?.trim();
    const legacyDedicatedSecret = this.configService.get<string>('TOTP_ENCRYPTION_KEY')?.trim();
    const rawSecret = primarySecret || legacyDedicatedSecret;
    const env = (process.env.NODE_ENV || 'development').toLowerCase();
    const isStrictEnv = env === 'production' || env === 'staging';

    if (!primarySecret && legacyDedicatedSecret && isStrictEnv) {
      this.logger.warn(
        'ENCRYPTION_KEY is not set; using dedicated TOTP_ENCRYPTION_KEY until ENCRYPTION_KEY is provisioned.',
      );
    }

    if (isStrictEnv && (!rawSecret || rawSecret.length < 32)) {
      throw new Error(
        'FATAL SECURITY ERROR: Dedicated ENCRYPTION_KEY (min 32 chars) must be configured in production/staging.',
      );
    }

    if (!rawSecret && env !== 'test' && env !== 'development') {
      throw new Error('FATAL SECURITY ERROR: ENCRYPTION_KEY is required.');
    }

    const effectiveSecret =
      rawSecret ||
      `dev-only-ephemeral-key-${process.pid}-${crypto.createHash('sha256').update(__dirname).digest('hex').slice(0, 16)}`;

    this.key = crypto.createHash('sha256').update(effectiveSecret).digest();

    const prevSecret = this.configService.get<string>('ENCRYPTION_KEY_PREVIOUS')?.trim();
    this.previousKey = prevSecret && prevSecret.length >= 16
      ? crypto.createHash('sha256').update(prevSecret).digest()
      : null;
  }

  /**
   * Encrypts plaintext string using AES-256-GCM.
   * Fails closed (throws) if encryption cannot be completed.
   */
  encrypt(plainText: string): string {
    if (!plainText) return plainText;

    try {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv(this.algorithm, this.key, iv);

      let encrypted = cipher.update(plainText, 'utf8', 'hex');
      encrypted += cipher.final('hex');

      const authTag = cipher.getAuthTag().toString('hex');
      return `enc:v1:${iv.toString('hex')}:${authTag}:${encrypted}`;
    } catch (err: any) {
      this.logger.error(`Field encryption failed: ${err?.message || 'unknown error'}`);
      throw new InternalServerErrorException('Sensitive field encryption failed.');
    }
  }

  private decryptWithKey(iv: Buffer, authTag: Buffer, encryptedHex: string, key: Buffer): string {
    const decipher = crypto.createDecipheriv(this.algorithm, key, iv);
    decipher.setAuthTag(authTag);
    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  /**
   * Decrypts versioned ciphertext ("enc:v1:<iv>:<tag>:<ct>").
   * Supports controlled key rotation via ENCRYPTION_KEY_PREVIOUS.
   * Rejects unsupported ciphertext versions and corrupted payloads.
   */
  decrypt(cipherText: string): string {
    if (!cipherText) return cipherText;

    if (!cipherText.startsWith('enc:')) {
      // Legacy unencrypted record passthrough (read-only compatibility during migration)
      return cipherText;
    }

    if (!cipherText.startsWith('enc:v1:')) {
      throw new InternalServerErrorException('Unsupported encrypted field version.');
    }

    const parts = cipherText.split(':');
    if (parts.length !== 5) {
      throw new InternalServerErrorException('Corrupted encrypted field format.');
    }

    const iv = Buffer.from(parts[2], 'hex');
    const authTag = Buffer.from(parts[3], 'hex');
    const encryptedHex = parts[4];

    try {
      return this.decryptWithKey(iv, authTag, encryptedHex, this.key);
    } catch (primaryErr: any) {
      if (this.previousKey) {
        try {
          return this.decryptWithKey(iv, authTag, encryptedHex, this.previousKey);
        } catch {
          // Fall through to fail-closed error
        }
      }
      this.logger.warn(`Decryption or auth tag verification failed: ${primaryErr?.message || 'invalid ciphertext'}`);
      throw new InternalServerErrorException('Encrypted field integrity verification failed.');
    }
  }

  /**
   * Re-encrypts an existing encrypted or legacy value under the current active ENCRYPTION_KEY.
   */
  rotateCiphertext(value: string): string {
    if (!value) return value;
    const plain = value.startsWith('enc:') ? this.decrypt(value) : value;
    return this.encrypt(plain);
  }

  /**
   * Mask Indian National ID / ABHA / Aadhaar number for safe display.
   * Input: "1234 5678 9012" or "91-1234-5678-9012" -> "XXXX-XXXX-9012"
   */
  maskNationalId(id: string): string {
    if (!id) return '';
    const clean = id.replace(/[^0-9A-Za-z]/g, '');
    if (clean.length <= 4) return '****';
    const last4 = clean.slice(-4);
    return `XXXX-XXXX-${last4}`;
  }

  /**
   * Mask telephone number for safe display.
   * Input: "+91 8114240263" -> "+91 ******0263"
   */
  maskPhone(phone: string): string {
    if (!phone) return '';
    const digits = phone.replace(/[^0-9]/g, '');
    if (digits.length <= 4) return '******';
    const last4 = digits.slice(-4);
    return `+91 ******${last4}`;
  }

  /**
   * Mask email address for safe display.
   * Input: "patient@medinexa.com" -> "p***t@medinexa.com"
   */
  maskEmail(email: string): string {
    if (!email || !email.includes('@')) return email;
    const [local, domain] = email.split('@');
    if (local.length <= 2) return `*@${domain}`;
    const first = local[0];
    const last = local[local.length - 1];
    return `${first}***${last}@${domain}`;
  }
}
