import { closePool } from '../../swim-swam-server/src/services/dbService';
import { logLevels } from '../../swim-swam-server/src/services/logger';
import { maintenanceJobs } from './services/maintenance.jobs';
import { startScheduler } from './services/scheduler.service';

const stopScheduler = startScheduler(maintenanceJobs);

logLevels.info('Maintenance worker started');

let stopping = false;
const shutdown = async (signal: string) => {
  if (stopping) return;
  stopping = true;
  logLevels.info('Stopping maintenance worker', { signal });
  try {
    await stopScheduler();
    await closePool();
  } catch (error) {
    logLevels.error('Failed to stop maintenance worker', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exitCode = 1;
  }
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
