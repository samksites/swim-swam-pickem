// Competition Service
// Handles all business logic for competition operations

import { buildCompetitionsFilterQueries, competitionQueries, queryCompetitionInfoUsers } from '../sql/competition.queries';
import { userQueries } from '../sql/user.queries';
import { getClient, query } from './dbService';
import { CompetitionData } from '../models/competition.model';
import { logLevels } from './logger';
import { formatEasternDateTime, parseEasternDateTime } from '../utils/easternTime';

export class CompetitionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CompetitionValidationError';
  }
}

type CompetitionStatus = 'incomplete' | 'upcoming' | 'open' | 'current' | 'completed';
type CompetitionGender = 'M' | 'W' | 'B';
type MeetType = 'SCY' | 'SCM' | 'LCM';
type CompetitionListFilters = {
  statuses?: CompetitionStatus[];
  search?: string;
  page?: number;
  pageSize?: number;
};

type CompetitionListResult = {
  items: any[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

type UserEventPickInput = {
  eventId: number;
  predictedWinnerId: number | null;
  predictedSecondId: number | null;
  predictedThirdId: number | null;
  predictedFourthId: number | null;
};

type SaveUserPicksResult = {
  userCompetitionId: number;
  savedCount: number;
};

export type CompetitionResultUpdate = {
  eventId: number;
  swimmerId: number;
  placeFinish: number | null;
  position: number | null;
};

type StoredUserEventPickRow = {
  event_id: number;
  predicted_winner_id: number | null;
  predicted_second_id: number | null;
  predicted_third_id: number | null;
  predicted_fourth_id: number | null;
};

interface PersistedSwimmer {
  swimmer_id: string;
  swimmer_name: string;
  swimmer_time: string | null;
  place_finish: number;
}

interface PersistedEvent {
  event_id: string;
  event_title: string;
  event_order: number;
  swimmers: PersistedSwimmer[];
}

interface PersistedDay {
  day_id: string;
  day_title: string;
  day_order: number;
  events: PersistedEvent[];
}

interface PersistedCompetition {
  title: string;
  entries_open: string;
  status: CompetitionStatus;
  starts_on: string;
  gender: CompetitionGender;
  meet_type: MeetType;
  picks_per_event: number;
  days: PersistedDay[];
}

interface CompetitionFullRow {
  comp_id: number;
  title: string;
  entries_open: Date;
  status: CompetitionStatus;
  starts_on: Date;
  gender: CompetitionGender;
  meet_type: MeetType;
  picks_per_event: number;
  day_id: number | null;
  day_title: string | null;
  day_order: number | null;
  event_id: number | null;
  event_title: string | null;
  event_order: number | null;
  swimmer_id: number | null;
  swimmer_name: string | null;
  swimmer_time: string | null;
  place_finish: number | null;
}

const toPersistedId = (value?: string): string => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '-1';
};

const mapStatus = (status: CompetitionData['status']): CompetitionStatus => {
  if (typeof status === 'number') {
    if (status <= -1) return 'incomplete';
    if (status === 3) return 'completed';
    if (status === 2) return 'current';
    if (status === 1) return 'open';
    return 'upcoming';
  }

  if (status === 'incomplete' || status === 'upcoming' || status === 'open' || status === 'current' || status === 'completed') {
    return status;
  }

  const normalized = String(status).trim().toLowerCase();
  if (normalized === 'uncomplete' || normalized === 'uncompleted' || normalized === 'uncompleate') {
    return 'incomplete';
  }
  if (normalized === 'complete' || normalized === 'compleate') {
    return 'completed';
  }

  return 'upcoming';
};

const mapGender = (gender: string): CompetitionGender => {
  const normalized = String(gender).trim().toLowerCase();
  if (normalized === 'w') return 'W';
  if (normalized === 'm') return 'M';
  if (normalized === 'c' || normalized === 'b') return 'B';
  if (normalized === 'womens' || normalized === 'women') return 'W';
  if (normalized === 'mens' || normalized === 'men') return 'M';
  return 'B';
};

const mapMeetType = (type?: string): MeetType => {
  const normalized = String(type ?? '').trim().toLowerCase();
  if (normalized === 'scm') return 'SCM';
  if (normalized === 'lcm') return 'LCM';
  return 'SCY';
};

const mapDbGenderToFrontend = (gender: CompetitionGender): 'm' | 'w' | 'c' => {
  if (gender === 'M') return 'm';
  if (gender === 'W') return 'w';
  return 'c';
};

const mapDbTypeToFrontend = (type: MeetType): 'scy' | 'scm' | 'lcm' => {
  if (type === 'SCM') return 'scm';
  if (type === 'LCM') return 'lcm';
  return 'scy';
};

const normalizeCompetition = (input: CompetitionData): PersistedCompetition => {
  let start: Date;
  try {
    start = parseEasternDateTime(input.startDate ?? input.starts_on ?? '');
  } catch (error) {
    throw new CompetitionValidationError(error instanceof Error ? error.message : 'Invalid competition start date and time.');
  }
  if (start.getTime() <= Date.now()) {
    throw new CompetitionValidationError('Competition start date and time must be in the future.');
  }
  const meetType = input.meet_type ?? input.type;
  const picksPerEvent = input.picks_per_event ?? input.picksPerEvent ?? 4;

  if (!Number.isInteger(picksPerEvent) || picksPerEvent < 1 || picksPerEvent > 4) {
    throw new CompetitionValidationError('Picks per event must be an integer between 1 and 4.');
  }

  const days = (input.days ?? []).map((day, dayIndex) => {
    const events = (day.events ?? []).map((event, eventIndex) => {
      const swimmers = (event.swimmers ?? []).map((swimmer, swimmerIndex) => ({
        swimmer_id: toPersistedId(swimmer.swimmer_id ?? swimmer.id),
        swimmer_name: swimmer.swimmer_name ?? swimmer.name ?? '',
        swimmer_time: swimmer.swimmer_time ?? swimmer.time ?? null,
        place_finish: swimmer.place_finish ?? swimmerIndex + 1,
      }));

      return {
        event_id: toPersistedId(event.event_id ?? event.id),
        event_title: event.event_title ?? event.title ?? '',
        event_order: event.event_order ?? event.index ?? eventIndex + 1,
        swimmers,
      };
    });

    return {
      day_id: toPersistedId(day.day_id ?? day.id),
      day_title: day.day_title ?? day.title ?? `Day ${dayIndex + 1}`,
      day_order: day.day_order ?? dayIndex + 1,
      events,
    };
  });

  const dayTitles = new Set<string>();
  for (const day of days) {
    const normalizedDayTitle = day.day_title.trim().toLowerCase();
    if (dayTitles.has(normalizedDayTitle)) {
      throw new CompetitionValidationError(`Day title "${day.day_title.trim()}" is duplicated. Each day must have a unique title.`);
    }
    dayTitles.add(normalizedDayTitle);
  }

  return {
    title: input.title,
    entries_open: new Date().toISOString(),
    status: mapStatus(input.status),
    starts_on: start.toISOString(),
    gender: mapGender(input.gender),
    meet_type: mapMeetType(meetType),
    picks_per_event: picksPerEvent,
    days,
  };
};

const withCreateTemplate = (input: PersistedCompetition): PersistedCompetition => {
  if (input.days.length > 0) {
    return input;
  }

  return {
    ...input,
    days: [
      {
        day_id: '-1',
        day_title: 'Day 1',
        day_order: 1,
        events: [
        ],
      },
    ],
  };
};

export class CompetitionService {
  

  //######################################################################
  // Query competition section
  //######################################################################
  /**
   * Get all competitions
   */
  async getAllCompetitions() {
    try {
      const result = await query(queryCompetitionInfoUsers.getAllCompetitions);
      return result.rows;
    } catch (error) {
      throw new Error(`Failed to get competitions: ${error}`);
    }
  }

  /**
   * Get competition by ID
   */
  async getCompetitionById(id: string) {
    try {
      const result = await query(queryCompetitionInfoUsers.getCompetitionById, [id]);
      return result.rows[0] || null;
    } catch (error) {
      throw new Error(`Failed to get competition: ${error}`);
    }
  }

  /**
   * Get full competition details needed by the editor (days, events, swimmers).
   */
  async getCompetitionEditorDataById(id: string): Promise<CompetitionData | null> {
    try {
      const result = await query(queryCompetitionInfoUsers.getCompetitionFullById, [id]);
      const rows = result.rows as CompetitionFullRow[];

      if (rows.length === 0) {
        return null;
      }

      const firstRow = rows[0];
      const daysMap = new Map<number, CompetitionData['days'][number]>();
      const eventsMap = new Map<string, CompetitionData['days'][number]['events'][number]>();

      for (const row of rows) {
        if (row.day_id != null && !daysMap.has(row.day_id)) {
          daysMap.set(row.day_id, {
            id: String(row.day_id),
            title: row.day_title ?? '',
            day_id: String(row.day_id),
            day_title: row.day_title ?? '',
            day_order: row.day_order ?? 0,
            events: [],
          });
        }

        if (row.day_id != null && row.event_id != null) {
          const eventKey = `${row.day_id}:${row.event_id}`;
          if (!eventsMap.has(eventKey)) {
            const day = daysMap.get(row.day_id);
            if (!day) continue;

            const event = {
              id: String(row.event_id),
              title: row.event_title ?? '',
              index: row.event_order ?? 0,
              event_id: String(row.event_id),
              event_title: row.event_title ?? '',
              event_order: row.event_order ?? 0,
              swimmers: [],
            };

            day.events.push(event);
            eventsMap.set(eventKey, event);
          }

          if (row.swimmer_id != null) {
            const event = eventsMap.get(eventKey);
            if (!event) continue;

            event.swimmers.push({
              id: String(row.swimmer_id),
              name: row.swimmer_name ?? '',
              time: row.swimmer_time,
              swimmer_id: String(row.swimmer_id),
              swimmer_name: row.swimmer_name ?? '',
              swimmer_time: row.swimmer_time,
              place_finish: row.place_finish ?? undefined,
            });
          }
        }
      }

      const days = Array.from(daysMap.values()).sort((a, b) => (a.day_order ?? 0) - (b.day_order ?? 0));
      for (const day of days) {
        day.events.sort((a, b) => (a.event_order ?? 0) - (b.event_order ?? 0));
      }

      return {
        id: String(firstRow.comp_id),
        comp_id: String(firstRow.comp_id),
        title: firstRow.title,
        entries_open: firstRow.entries_open.toISOString(),
        status: firstRow.status,
        startDate: formatEasternDateTime(firstRow.starts_on),
        starts_on: firstRow.starts_on.toISOString(),
        gender: mapDbGenderToFrontend(firstRow.gender),
        type: mapDbTypeToFrontend(firstRow.meet_type),
        meet_type: firstRow.meet_type,
        picksPerEvent: firstRow.picks_per_event ?? 4,
        picks_per_event: firstRow.picks_per_event ?? 4,
        days,
      };
    } catch (error) {
      throw new Error(`Failed to get full competition data: ${error}`);
    }
  }

  /**
   * Get competitions by status
   */
  async getCompetitionsByStatus(status: CompetitionStatus) {
    try {
      const result = await query(queryCompetitionInfoUsers.getCompetitionsByStatus, [status]);
      return result.rows;
    } catch (error) {
      throw new Error(`Failed to get competitions by status: ${error}`);
    }
  }

    /**
   * Get active competitions
   */
  async getActiveCompetitions() {
    try {
      const result = await query(userQueries.getActiveCompetitions);
      return result.rows;
    } catch (error) {
      throw new Error(`Failed to get active competitions: ${error}`);
    }
  }

  /**
   * Get active competitions for public pages.
   */
  async getPublicActiveCompetitions() {
    try {
      const result = await query(queryCompetitionInfoUsers.getActiveCompetitions);
      return result.rows;
    } catch (error) {
      throw new Error(`Failed to get public active competitions: ${error}`);
    }
  }

  async getHomePageCompetitions(publicUserId?: number) {
    try {
      const activeCompetitionsResult = await query(queryCompetitionInfoUsers.getActiveCompetitions);
      const enteredOpenCompetitionsResult = publicUserId
        ? await query(competitionQueries.getOpenCompetitionsEnteredByUser, [publicUserId])
        : { rows: [] };

      return {
        competitions: activeCompetitionsResult.rows,
        enteredOpenCompetitions: enteredOpenCompetitionsResult.rows,
      };
    } catch (error) {
      throw new Error(`Failed to get home page competitions: ${error}`);
    }
  }

  /**
   * Get saved picks for one user in one competition using swimmer IDs.
   */
  async getUserCompetitionPicks(publicUserId: number, competitionId: number): Promise<UserEventPickInput[]> {
    try {
      if (!Number.isInteger(publicUserId) || publicUserId <= 0) {
        throw new CompetitionValidationError('publicUserId must be a positive integer.');
      }

      if (!Number.isInteger(competitionId) || competitionId <= 0) {
        throw new CompetitionValidationError('competitionId must be a positive integer.');
      }

      const result = await query(competitionQueries.getUserPicksByCompetition, [competitionId, publicUserId]);
      const rows = result.rows as StoredUserEventPickRow[];

      return rows.map((row) => ({
        eventId: Number(row.event_id),
        predictedWinnerId: row.predicted_winner_id == null ? null : Number(row.predicted_winner_id),
        predictedSecondId: row.predicted_second_id == null ? null : Number(row.predicted_second_id),
        predictedThirdId: row.predicted_third_id == null ? null : Number(row.predicted_third_id),
        predictedFourthId: row.predicted_fourth_id == null ? null : Number(row.predicted_fourth_id),
      }));
    } catch (error) {
      if (error instanceof CompetitionValidationError) {
        throw error;
      }

      throw new Error(`Failed to get user competition picks: ${error}`);
    }
  }

  /**
   * Get all competitions a user has entered (has a UserCompetitions row for).
   */
  async getCompetitionsEnteredByUser(publicUserId: number): Promise<any[]> {
    try {
      if (!Number.isInteger(publicUserId) || publicUserId <= 0) {
        throw new CompetitionValidationError('publicUserId must be a positive integer.');
      }

      const result = await query(competitionQueries.getCompetitionsEnteredByUser, [publicUserId]);
      return result.rows;
    } catch (error) {
      if (error instanceof CompetitionValidationError) {
        throw error;
      }

      throw new Error(`Failed to get competitions entered by user: ${error}`);
    }
  }

    async completeCompetition(competitionId: number): Promise<void> {
    if (!Number.isInteger(competitionId) || competitionId <= 0) {
      throw new CompetitionValidationError('A valid competition ID is required.');
    }
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const competition = await client.query(queryCompetitionInfoUsers.getCompetitionById, [competitionId]);
      if (competition.rows.length === 0) {
        throw new CompetitionValidationError('Competition not found.');
      }
      const incomplete = await client.query(competitionQueries.getIncompleteResultEvents, [competitionId]);
      if (incomplete.rows.length > 0) {
        throw new CompetitionValidationError(`${incomplete.rows.length} event(s) still need results before the competition can be completed.`);
      }
      await client.query(competitionQueries.completeCompetition, [competitionId]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof CompetitionValidationError) throw error;
      throw new Error(`Failed to complete competition: ${error}`);
    } finally {
      client.release();
    }
  }

  /**
   * Saved results for a competition, keyed by event, from the Results table.
   */
  async getSavedCompetitionResults(competitionId: number): Promise<Array<{ eventId: number; entries: Array<{ place: number; swimmerId: number }> }>> {
    const result = await query(competitionQueries.getResultsByCompetition, [competitionId]);

    return result.rows.map((row: Record<string, number | null>) => ({
      eventId: Number(row.event_id),
      entries: [1, 2, 3, 4]
        .filter((slot) => row[`result_${slot}`] != null && row[`swimmer_id_${slot}`] != null)
        .map((slot) => ({ place: Number(row[`result_${slot}`]), swimmerId: Number(row[`swimmer_id_${slot}`]) })),
    }));
  }

  /**
   * Save swimmer finish places for one competition. A null place is stored after
   * the competition's configured pick slots because place_finish is non-null.
   */
  async updateCompetitionResults(competitionId: number, results: CompetitionResultUpdate[]): Promise<number> {
    if (!Number.isInteger(competitionId) || competitionId <= 0) {
      throw new CompetitionValidationError('A valid competition ID is required.');
    }

    if (!Array.isArray(results)) {
      throw new CompetitionValidationError('Competition results must be an array.');
    }

    const client = await getClient();
    try {
      await client.query('BEGIN');

      const competitionResult = await client.query(queryCompetitionInfoUsers.getCompetitionById, [competitionId]);
      if (competitionResult.rows.length === 0) {
        throw new CompetitionValidationError('Competition not found.');
      }
      if (competitionResult.rows[0].status === 'completed') {
        throw new CompetitionValidationError('This competition is completed and can no longer be changed.');
      }
      const picksPerEvent = Number(competitionResult.rows[0].picks_per_event ?? 4);
      const updatedSwimmerIds = new Set<number>();
      const slotsByEvent = new Map<number, Array<{ place: number; swimmerId: number } | null>>();

      for (const result of results) {
        if (!Number.isInteger(result.eventId) || result.eventId <= 0 || !Number.isInteger(result.swimmerId) || result.swimmerId <= 0) {
          throw new CompetitionValidationError('Each result must include valid event and swimmer IDs.');
        }
        if (result.placeFinish !== null && (!Number.isInteger(result.placeFinish) || result.placeFinish < 1 || result.placeFinish > picksPerEvent)) {
          throw new CompetitionValidationError(`Place must be between 1 and ${picksPerEvent}, or unplaced.`);
        }
        if (updatedSwimmerIds.has(result.swimmerId)) {
          throw new CompetitionValidationError(`Swimmer ${result.swimmerId} appears more than once in the results.`);
        }
        updatedSwimmerIds.add(result.swimmerId);

        const updateResult = await client.query(competitionQueries.updateCompetitionSwimmerPlace, [
          result.swimmerId,
          result.eventId,
          result.placeFinish ?? picksPerEvent + 1,
          competitionId,
        ]);
        if (updateResult.rowCount !== 1) {
          throw new CompetitionValidationError(`Swimmer ${result.swimmerId} does not belong to event ${result.eventId} in this competition.`);
        }

        const eventSlots = slotsByEvent.get(result.eventId) ?? [null, null, null, null];
        if (result.placeFinish !== null) {
          const slotIndex = Number(result.position) - 1;
          if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= picksPerEvent) {
            throw new CompetitionValidationError(`Row position must be between 1 and ${picksPerEvent}.`);
          }
          if (eventSlots[slotIndex] !== null) {
            throw new CompetitionValidationError(`Row ${slotIndex + 1} is used more than once in event ${result.eventId}.`);
          }
          eventSlots[slotIndex] = { place: result.placeFinish, swimmerId: result.swimmerId };
        }
        slotsByEvent.set(result.eventId, eventSlots);
      }

      // Take back points awarded by the previously saved results of only the events being changed.
      const changedEventIds = [...slotsByEvent.keys()];
      await client.query(competitionQueries.adjustScoresForEvents, [competitionId, changedEventIds, -1]);

      for (const [eventId, eventSlots] of slotsByEvent) {
        let previousPlace = 0;
        let hasGap = false;
        for (const slot of eventSlots) {
          if (!slot) {
            hasGap = true;
            continue;
          }
          if (hasGap) {
            throw new CompetitionValidationError(`Results for event ${eventId} must be entered from the top row without gaps.`);
          }
          if (previousPlace === 0 && slot.place !== 1) {
            throw new CompetitionValidationError(`The first row for event ${eventId} must be place 1.`);
          }
          if (slot.place < previousPlace || slot.place > previousPlace + 1) {
            throw new CompetitionValidationError(`Places for event ${eventId} must stay the same or go up by one from each row to the next.`);
          }
          previousPlace = slot.place;
        }

        await client.query(competitionQueries.upsertCompetitionResults, [
          competitionId,
          eventId,
          ...eventSlots.flatMap((slot) => [slot?.place ?? null, slot?.swimmerId ?? null]),
        ]);
      }

      await client.query(competitionQueries.adjustScoresForEvents, [competitionId, changedEventIds, 1]);

      await client.query('COMMIT');
      return results.length;
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof CompetitionValidationError) {
        throw error;
      }
      throw new Error(`Failed to update competition results: ${error}`);
    } finally {
      client.release();
    }
  }

  /**
   * Save or update all picks for one user in one competition using swimmer IDs.
   */
  async saveUserCompetitionPicks(
    publicUserId: number,
    competitionId: number,
    picks: UserEventPickInput[],
    picksStatus: -1 | 1,
  ): Promise<SaveUserPicksResult> {
    const client = await getClient();

    try {
      if (!Number.isInteger(publicUserId) || publicUserId <= 0) {
        throw new CompetitionValidationError('publicUserId must be a positive integer.');
      }

      if (!Number.isInteger(competitionId) || competitionId <= 0) {
        throw new CompetitionValidationError('competitionId must be a positive integer.');
      }

      if (!Array.isArray(picks) || picks.length === 0) {
        throw new CompetitionValidationError('At least one pick is required.');
      }
      if (picksStatus !== -1 && picksStatus !== 1) {
        throw new CompetitionValidationError('picksStatus must be -1 or 1.');
      }

      await client.query('BEGIN');

      await client.query('SELECT pg_advisory_xact_lock(1463899187, 1)');
      const competitionResult = await client.query(competitionQueries.lockCompetitionForPicks, [competitionId]);
      if (competitionResult.rows.length === 0) {
        throw new CompetitionValidationError('Competition not found.');
      }
      if (competitionResult.rows[0].status !== 'open' || !competitionResult.rows[0].entries_not_closed) {
        throw new CompetitionValidationError('Entries are closed for this competition.');
      }
      const picksPerEvent = Number(competitionResult.rows[0].picks_per_event ?? 4);

      const userCompetitionResult = await client.query(competitionQueries.upsertUserCompetitionEntry, [
        publicUserId,
        competitionId,
        picksStatus,
      ]);

      const userCompetitionId = Number(userCompetitionResult.rows[0]?.user_competition_id ?? 0);
      if (!Number.isInteger(userCompetitionId) || userCompetitionId <= 0) {
        throw new Error('Failed to resolve user competition entry.');
      }

      for (const pick of picks) {
        const eventId = Number(pick.eventId);
        const winnerId = pick.predictedWinnerId == null ? null : Number(pick.predictedWinnerId);
        const secondId = pick.predictedSecondId == null ? null : Number(pick.predictedSecondId);
        const thirdId = pick.predictedThirdId == null ? null : Number(pick.predictedThirdId);
        const fourthId = pick.predictedFourthId == null ? null : Number(pick.predictedFourthId);

        const ids = [winnerId, secondId, thirdId, fourthId];
        const providedIds = ids.filter((id): id is number => id != null);
        const allProvidedIdsValid = providedIds.every((id) => Number.isInteger(id) && id > 0);
        if (!Number.isInteger(eventId) || eventId <= 0 || !allProvidedIdsValid) {
          throw new CompetitionValidationError('Each pick must include a valid eventId and optional valid swimmer IDs.');
        }
        if (providedIds.length > picksPerEvent) {
          throw new CompetitionValidationError(`Each event allows at most ${picksPerEvent} swimmer picks.`);
        }

        if (new Set(providedIds).size !== providedIds.length) {
          throw new CompetitionValidationError(`Each event pick must use unique swimmers (event ${eventId}).`);
        }

        const eventResult = await client.query(competitionQueries.getEventCompetitionCount, [eventId, competitionId]);
        const eventCount = Number(eventResult.rows[0]?.event_count ?? 0);
        if (eventCount !== 1) {
          throw new CompetitionValidationError(`Event ${eventId} does not belong to competition ${competitionId}.`);
        }

        if (providedIds.length > 0) {
          const swimmerResult = await client.query(competitionQueries.getEventSwimmerIdCount, [eventId, providedIds]);
          const swimmerCount = Number(swimmerResult.rows[0]?.swimmer_count ?? 0);
          if (swimmerCount !== providedIds.length) {
            throw new CompetitionValidationError(`One or more swimmer IDs are invalid for event ${eventId}.`);
          }
        }

        await client.query(competitionQueries.upsertPickBySwimmerIds, [
          userCompetitionId,
          eventId,
          winnerId,
          secondId,
          thirdId,
          fourthId,
        ]);
      }

      await client.query('COMMIT');
      return {
        userCompetitionId,
        savedCount: picks.length,
      };
    } catch (error) {
      await client.query('ROLLBACK');

      if (error instanceof CompetitionValidationError) {
        throw error;
      }

      throw new Error(`Failed to save user competition picks: ${error}`);
    } finally {
      client.release();
    }
  }

  /**
   * Get competitions using status and search filters.
   */
  async getCompetitionsByFilters(filters: CompetitionListFilters): Promise<CompetitionListResult> {
    try {
      const statuses = (filters.statuses ?? []).filter(Boolean);
      const search = String(filters.search ?? '').trim();
      const page = Math.max(1, Number(filters.page ?? 1));
      const pageSize = Math.max(1, Number(filters.pageSize ?? 10));
      const offset = (page - 1) * pageSize;

      const conditions: string[] = [];
      const params: Array<string[] | string> = [];

      if (statuses.length > 0) {
        params.push(statuses);
        conditions.push(`status = ANY($${params.length}::text[])`);
      }

      if (search.length > 0) {
        params.push(`%${search}%`);
        conditions.push(`title ILIKE $${params.length}`);
      }

      const limitParamIndex = params.length + 1;
      const offsetParamIndex = params.length + 2;
      const queries = buildCompetitionsFilterQueries(conditions, limitParamIndex, offsetParamIndex);

      const countResult = await query(queries.countQuery, params as any[]);
      const totalCount = Number(countResult.rows[0]?.total_count ?? 0);

      const dataParams = [...params, pageSize, offset];
      const dataResult = await query(queries.dataQuery, dataParams as any[]);

      return {
        items: dataResult.rows,
        totalCount,
        page,
        pageSize,
        totalPages: Math.ceil(totalCount / pageSize),
      };
    } catch (error) {
      throw new Error(`Failed to get competitions by filters: ${error}`);
    }
  }


  //######################################################################
  // Mutation competition section
  //######################################################################


  /**
   * Create or update competition
   */
  async updateCompetition(id: number, upDateData: CompetitionData, userId: string): Promise<number> {

    let competitionId: number = Number.isNaN(id) ? -1 : id;
    const normalizedData = normalizeCompetition(upDateData);
    const isCreate = competitionId < 0;
    const competitionDataToPersist = isCreate ? withCreateTemplate(normalizedData) : normalizedData;
    const client = await getClient();

    try {
      // Start transaction
      await client.query('BEGIN');


      if (isCreate) {
        logLevels.info(`Creating new competition`, { userId, timestamp: new Date().toISOString()});
        const maxIdResult = await client.query(competitionQueries.getCompetitionMaxID);
        competitionId = maxIdResult.rows[0].max_id || 1; // Start at 1 if no competitions exist
        logLevels.info(`Generated new competition ID`, {competitionId});
      }

        const result = await client.query(competitionQueries.upsertCompetition, [
          competitionId,
          competitionDataToPersist.title,
          competitionDataToPersist.entries_open,
          competitionDataToPersist.status,
          competitionDataToPersist.starts_on,
          competitionDataToPersist.gender,
          competitionDataToPersist.meet_type,
          competitionDataToPersist.picks_per_event
        ]);

        /**
        * ###################################################################################
        * This section handles inserting new days and updating existing days for the competition. 
        * It builds batch insert and update queries using the SqlUtils helper functions, 
        * and executes them within the same transaction as the competition upsert. 
        * This ensures that all changes to the competition and its associated days are atomic - if any part fails, 
        * the entire transaction will be rolled back to maintain data integrity.
        * ###################################################################################
        */

        const maxDayIdResult = await client.query(competitionQueries.getCompetitionDaysMaxID, []);
        let maxDayId = (maxDayIdResult.rows[0]?.max_id ?? 0) + 1;

        const maxEventIdResult = await client.query(competitionQueries.getCompetitionEventsMaxID, []);
        let maxEventId = (maxEventIdResult.rows[0]?.max_id ?? 0) + 1;

        const maxSwimmerIdResult = await client.query(competitionQueries.getMaxSwimmerID, []);
        let maxSwimmerId = (maxSwimmerIdResult.rows[0]?.max_id ?? 0) + 1;

        const days = competitionDataToPersist.days || [];
        const compID = Number(result.rows[0].comp_id);
        const keepEventIds: number[] = [];
        const keepSwimmerIds: number[] = [];

        const dayEntries = days.map((day) => {
          const parsedDayId = Number(day.day_id);
          const dayID = Number.isFinite(parsedDayId) && parsedDayId > 0 ? parsedDayId : maxDayId++;
          return { day, dayID };
        });
        const keepDayIds = dayEntries.map(({ dayID }) => dayID);
        await client.query(competitionQueries.deleteMissingDaysForCompetition, [compID, keepDayIds]);

        for (let i = 0; i < dayEntries.length; i++) {
          const { day, dayID } = dayEntries[i];

          await client.query(competitionQueries.upsertCompetitionDay, [
            dayID,
            compID,
            day.day_title,
            day.day_order,
          ]);

          for (let j = 0; j < day.events.length; j++) {
            const event = day.events[j];
            const parsedEventId = Number(event.event_id);
            const eventID = Number.isFinite(parsedEventId) && parsedEventId > 0 ? parsedEventId : maxEventId++;
            keepEventIds.push(eventID);

            await client.query(competitionQueries.upsertCompetitionEvent, [
              eventID,
              dayID,
              event.event_title,
              event.event_order,
            ]);

            for (let k = 0; k < event.swimmers.length; k++) {
              const swimmer = event.swimmers[k];
              const parsedSwimmerId = Number(swimmer.swimmer_id);
              const swimmerID = Number.isFinite(parsedSwimmerId) && parsedSwimmerId > 0 ? parsedSwimmerId : maxSwimmerId++;
              keepSwimmerIds.push(swimmerID);

              await client.query(competitionQueries.upsertSwimmerEntry, [
                swimmerID,
                eventID,
                swimmer.swimmer_name,
                swimmer.swimmer_time,
                swimmer.place_finish,
              ]);
            }
          }
        }

        await client.query(competitionQueries.deleteMissingSwimmersForCompetition, [compID, keepSwimmerIds]);
        await client.query(competitionQueries.deleteMissingEventsForCompetition, [compID, keepEventIds]);


      // Commit transaction
      await client.query('COMMIT');
      return competitionId;

    } catch (error) {
      logLevels.error(`Error during sql rolling back transaction`);
      // Rollback on error
      await client.query('ROLLBACK');
      logLevels.error(`Failed to ${id < 0 ? 'create' : 'update'} competition`, { 
        userId, 
        competitionData: upDateData,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw new Error(`Failed to ${id < 0 ? 'create' : 'update'} competition: ${error}`);
    } finally {
      // Always release client back to pool
      client.release();
    }
  }

}


export default new CompetitionService();
