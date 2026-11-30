import { query } from '../../../swim-swam-server/src/services/dbService';
import { maintenanceQueries } from '../sql/maintenance.queries';

type MaintenanceQuery = (text: string) => Promise<{ rowCount: number | null }>;

export async function removeStaleSessions(runQuery: MaintenanceQuery = query): Promise<number> {
  const result = await runQuery(maintenanceQueries.removeStaleSessions);
  if (result.rowCount === null) throw new Error('Session cleanup did not return an affected row count.');
  return result.rowCount;
}

export async function updateCompetitionStatuses(runQuery: MaintenanceQuery = query): Promise<number> {
  const result = await runQuery(maintenanceQueries.updateCompetitionStatuses);
  if (result.rowCount === null) throw new Error('Competition status update did not return an affected row count.');
  return result.rowCount;
}
