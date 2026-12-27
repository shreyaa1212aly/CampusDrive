import app from './app.js';
import { env } from './config/env.js';
import { SYSTEM_CONFIG } from './config/systemConfig.js';

app.listen(env.port, () => {
  console.log(
    `CampusDrive stateless API listening on port ${env.port} (problem=${SYSTEM_CONFIG.PROBLEM_NUMBER}, commit=${env.commitSha})`
  );
});
