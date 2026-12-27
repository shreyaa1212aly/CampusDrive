import { Router } from 'express';
import { env } from '../config/env.js';
import { SYSTEM_CONFIG, getPublicSystemConfig } from '../config/systemConfig.js';

const router = Router();

/**
 * Mandatory Hackathon Verification Endpoint
 * Expected shape: { "roll_no": "...", "problem": 3, "commit": "..." }
 */
router.get('/health', (_req, res) => {
  res.status(200).json({
    roll_no: env.studentRollNo,
    problem: SYSTEM_CONFIG.PROBLEM_NUMBER,
    commit: env.commitSha
  });
});

/**
 * Exposes centralized system parameters from systemConfig.js
 */
router.get('/api/config', (_req, res) => {
  res.status(200).json(getPublicSystemConfig());
});

export default router;
