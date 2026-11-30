import { logLevels } from '../../../swim-swam-server/src/services/logger';

export type ScheduledJob = {
  name: string;
  intervalMs: number;
  run: () => Promise<number>;
};

export function startScheduler(jobs: ScheduledJob[]): () => Promise<void> {
  const running = new Set<Promise<void>>();
  const timers = jobs.map((job) => {
    let active = false;
    const execute = () => {
      if (active) {
        logLevels.warn('Scheduled job is still running; skipping this interval', { job: job.name });
        return;
      }

      active = true;
      const task = Promise.resolve()
        .then(job.run)
        .then((count) => {
          logLevels.info('Scheduled job completed', { job: job.name, affectedRows: count });
        })
        .catch((error: unknown) => {
          logLevels.error('Scheduled job failed', {
            job: job.name,
            error: error instanceof Error ? error.message : String(error),
          });
        })
        .finally(() => {
          active = false;
          running.delete(task);
        });
      running.add(task);
    };

    execute();
    return setInterval(execute, job.intervalMs);
  });

  return async () => {
    timers.forEach(clearInterval);
    await Promise.all(running);
  };
}
