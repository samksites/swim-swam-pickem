import { removeStaleSessions, updateCompetitionStatuses } from './maintenance.service';
import type { ScheduledJob } from './scheduler.service';

export const maintenanceJobs: ScheduledJob[] = [
  { name: 'remove-stale-sessions', intervalMs: 5 * 60 * 1000, run: removeStaleSessions },
  { name: 'update-competition-statuses', intervalMs: 60 * 60 * 1000, run: updateCompetitionStatuses },
];
