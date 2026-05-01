import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'

const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 16

let encryptionKey = null

export function initCrypto(hexKey) {
  if (!hexKey || hexKey.length !== 64) {
    throw new Error(
      'ENCRYPTION_KEY_HEX must be a 64-character hex string (32 bytes for AES-256)'
    )
  }
  encryptionKey = Buffer.from(hexKey, 'hex')
  if (encryptionKey.length !== 32) {
    throw new Error('Invalid encryption key: decoded length is not 32 bytes')
  }
}

function getKey() {
  if (!encryptionKey) {
    throw new Error('Crypto not initialized. Call initCrypto() with ENCRYPTION_KEY_HEX first.')
  }
  return encryptionKey
}

export function encrypt(plaintext) {
  const key = getKey()
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return iv.toString('hex') + ':' + tag.toString('hex') + ':' + encrypted.toString('hex')
}

export function decrypt(ciphertext) {
  const key = getKey()
  const parts = ciphertext.split(':')
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted format')
  }
  const iv = Buffer.from(parts[0], 'hex')
  const tag = Buffer.from(parts[1], 'hex')
  const encrypted = Buffer.from(parts[2], 'hex')
  const decipher = createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(tag)
  return decipher.update(encrypted) + decipher.final('utf-8')
}
