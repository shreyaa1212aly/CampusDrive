import test from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEM_CONFIG, getPublicSystemConfig } from '../src/config/systemConfig.js';

test('centralized systemConfig matches Cloud Hackathon Problem 3 specification', () => {
  assert.equal(SYSTEM_CONFIG.PROBLEM_NUMBER, 3);
  assert.equal(SYSTEM_CONFIG.TENANT_QUOTA_MB, 15);
  assert.equal(SYSTEM_CONFIG.TENANT_QUOTA_BYTES, 15 * 1024 * 1024);
  assert.equal(SYSTEM_CONFIG.SHARE_EXPIRY_MINUTES, 10);
  assert.equal(SYSTEM_CONFIG.SHARE_EXPIRY_SECONDS, 600);
  assert.equal(SYSTEM_CONFIG.MAX_VERSIONS_KEPT, 3);
  assert.deepEqual(SYSTEM_CONFIG.ALLOWED_EXTENSIONS, ['pdf', 'png', 'jpg', 'jpeg', 'docx']);
});

test('getPublicSystemConfig returns matching public parameters', () => {
  const pub = getPublicSystemConfig();
  assert.equal(pub.quotaBytes, 15 * 1024 * 1024);
  assert.equal(pub.shareExpiryMinutes, 10);
  assert.equal(pub.maxVersionsKept, 3);
  assert.ok(pub.allowedExtensions.includes('pdf'));
  assert.ok(pub.allowedExtensions.includes('docx'));
});
