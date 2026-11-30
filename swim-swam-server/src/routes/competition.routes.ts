import { Router, Request, Response, NextFunction } from 'express';
import { CompetitionData } from '../models/competition.model';
import competitionService, { CompetitionValidationError } from '../services/competition.service';
import { logLevels } from '../services/logger';
import { requireAdminWithUserId, extractUserId, requireAdmin } from '../middleware/auth.middleware';
import { getSessionCookieValue, getSessionUser, getUserBySessionId } from '../services/auth.service';
import { query } from '../services/dbService';
import { competitionPageQueries } from '../sql/competitionPage.queries';

const router = Router();

type CompetitionListStatus = 'incomplete' | 'upcoming' | 'open' | 'current' | 'completed';
type RawPublicPick = {
  eventId?: string | number;
  predictedWinnerId?: string | number | null;
  predictedSecondId?: string | number | null;
  predictedThirdId?: string | number | null;
  predictedFourthId?: string | number | null;
};

const toNullableNumber = (value: string | number | null | undefined): number | null => {
  if (value === null || value === undefined || String(value).trim() === '') {
    return null;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const getAuthenticatedPublicUserId = async (req: Request): Promise<number | null> => {
  const tokenUser = getSessionUser(req.headers.cookie);
  const sessionCookieValue = tokenUser ? undefined : getSessionCookieValue(req.headers.cookie);
  const sessionUser = tokenUser ?? (sessionCookieValue ? await getUserBySessionId(sessionCookieValue) : null);
  if (!sessionUser) return null;

  const publicUserId = Number(sessionUser.publicUserId);
  return Number.isInteger(publicUserId) && publicUserId > 0 ? publicUserId : null;
};

// GET /api/competitions/search
// Search published competitions without exposing incomplete drafts.
router.get('/search', async (req: Request, res: Response) => {
  const search = req.query.search;
  const pageParam = req.query.page;
  if ((search !== undefined && typeof search !== 'string') ||
      (pageParam !== undefined && (typeof pageParam !== 'string' || !/^[1-9]\d*$/.test(pageParam)))) {
    res.status(400).json({ success: false, message: 'Invalid search or page' });
    return;
  }
  const page = pageParam === undefined ? 1 : Number(pageParam);
  if (!Number.isSafeInteger(page) || page > 1000000) {
    res.status(400).json({ success: false, message: 'Invalid page' });
    return;
  }

  try {
    const result = await competitionService.getCompetitionsByFilters({
      statuses: ['upcoming', 'open', 'current', 'completed'],
      search,
      page,
      pageSize: 10,
    });
    res.status(200).json({
      success: true,
      data: {
        items: result.items.map(({ comp_id, title, status, starts_on }) => ({ comp_id, title, status, starts_on })),
        totalPages: result.totalPages,
      },
    });
  } catch (error) {
    logLevels.error('Failed to search public competitions', {
      error: error instanceof Error ? error.message : String(error),
    });
    res.status(500).json({ success: false, message: 'Failed to search competitions' });
  }
});

// GET /api/competitions/live
// Returns public active competitions for the home page
router.get('/live', async (_req: Request, res: Response) => {
  try {
    const rows = await competitionService.getPublicActiveCompetitions();

    res.status(200).json({
      success: true,
      message: 'Live competitions retrieved successfully',
      data: rows,
    });
  } catch (error) {
    logLevels.error('Failed to query public live competitions', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(500).json({
      success: false,
      message: 'Failed to query live competitions',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

// GET /api/competitions/home
// Returns active public competitions and open competitions entered by the signed-in user.
router.get('/home', async (req: Request, res: Response) => {
  try {
    const tokenUser = getSessionUser(req.headers.cookie);
    const sessionCookieValue = tokenUser ? undefined : getSessionCookieValue(req.headers.cookie);
    const sessionUser = tokenUser ?? (sessionCookieValue ? await getUserBySessionId(sessionCookieValue) : null);
    const publicUserId = sessionUser ? Number(sessionUser.publicUserId) : undefined;
    const data = await competitionService.getHomePageCompetitions(publicUserId);

    res.status(200).json({
      success: true,
      message: 'Home page competitions retrieved successfully',
      data,
    });
  } catch (error) {
    logLevels.error('Failed to query home page competitions', {
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(500).json({
      success: false,
      message: 'Failed to query home page competitions',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.get('/public/:id/overview', async (req: Request, res: Response) => {
  try {
    const competitionId = Number(req.params.id);
    if (!Number.isInteger(competitionId) || competitionId <= 0) {
      res.status(400).json({ success: false, message: 'Valid competition ID is required' });
      return;
    }

    const publicUserId = await getAuthenticatedPublicUserId(req);
    const competition = await query(competitionPageQueries.competition, [competitionId]);
    if (competition.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Live or completed competition not found' });
      return;
    }
    const leaderboard = await query(competitionPageQueries.leaderboard, [competitionId]);
    const ownEntry = publicUserId === null
      ? null
      : leaderboard.rows.find((row) => row.public_user_id === publicUserId) ?? null;
    const picks = ownEntry ? await query(competitionPageQueries.picks, [competitionId, ownEntry.user_competition_id]) : null;
    res.status(200).json({
      success: true,
      data: {
        competition: competition.rows[0],
        signedIn: publicUserId !== null,
        myEntry: ownEntry ? { user_competition_id: ownEntry.user_competition_id, total_score: ownEntry.total_score, rank: ownEntry.rank } : null,
        picks: picks?.rows ?? [],
        leaderboard: leaderboard.rows.map(({ user_competition_id, username, total_score, rank }) => ({ user_competition_id, username, total_score, rank })),
      },
    });
  } catch (error) {
    logLevels.error('Failed to load competition overview', {
      competitionId: req.params.id,
      error: error instanceof Error ? error.message : String(error),
    });
    res.status(500).json({ success: false, message: 'Failed to load competition overview' });
  }
});

router.get('/public/:id/entries/:entryId/picks', async (req: Request, res: Response) => {
  try {
    const competitionId = Number(req.params.id);
    const entryId = Number(req.params.entryId);
    if (!Number.isSafeInteger(competitionId) || competitionId <= 0 ||
        !Number.isSafeInteger(entryId) || entryId <= 0) {
      res.status(400).json({ success: false, message: 'Valid competition and entry IDs are required' });
      return;
    }

    const entry = await query(competitionPageQueries.publicEntry, [competitionId, entryId]);
    if (entry.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Entry in a live or completed competition not found' });
      return;
    }
    const picks = await query(competitionPageQueries.picks, [competitionId, entryId]);
    res.status(200).json({ success: true, data: { username: entry.rows[0].username, picks: picks.rows } });
  } catch (error) {
    logLevels.error('Failed to load public entry picks', {
      competitionId: req.params.id,
      entryId: req.params.entryId,
      error: error instanceof Error ? error.message : String(error),
    });
    res.status(500).json({ success: false, message: 'Failed to load entry picks' });
  }
});

// GET /api/competitions/public/:id
// Returns competition entry data for non-admin pages.
router.get('/public/:id', async (req: Request, res: Response) => {
  try {
    const competitionId = String(req.params.id ?? '').trim();
    if (!competitionId) {
      res.status(400).json({
        success: false,
        message: 'Competition ID is required',
      });
      return;
    }

    const competition = await competitionService.getCompetitionEditorDataById(competitionId);
    if (!competition) {
      res.status(404).json({
        success: false,
        message: 'Competition not found',
      });
      return;
    }

    const entryData = {
      id: String(competition.id ?? competition.comp_id ?? competitionId),
      title: competition.title,
      startDate: String(competition.startDate ?? competition.starts_on ?? ''),
      picksPerEvent: competition.picksPerEvent ?? 4,
      days: (competition.days ?? []).map((day) => ({
        id: String(day.id ?? day.day_id ?? ''),
        title: String(day.title ?? day.day_title ?? ''),
        dayOrder: Number(day.day_order ?? 0),
        events: (day.events ?? []).map((event) => ({
          id: String(event.id ?? event.event_id ?? ''),
          title: String(event.title ?? event.event_title ?? ''),
          eventOrder: Number(event.event_order ?? event.index ?? 0),
          swimmers: (event.swimmers ?? []).map((swimmer) => ({
            id: String(swimmer.id ?? swimmer.swimmer_id ?? ''),
            name: String(swimmer.name ?? swimmer.swimmer_name ?? ''),
            time: swimmer.time ?? swimmer.swimmer_time ?? '',
            placeFinish: swimmer.place_finish ?? null,
          })),
        })),
      })),
    };

    res.status(200).json({
      success: true,
      message: 'Competition entry data retrieved successfully',
      data: entryData,
    });
  } catch (error) {
    logLevels.error('Failed to query public competition entry data', {
      competitionId: req.params.id,
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(500).json({
      success: false,
      message: 'Failed to query competition entry data',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

// POST /api/competitions/public/:id/picks
// Saves user picks for one competition using swimmer IDs.
router.get('/public/:id/picks', async (req: Request, res: Response) => {
  try {
    const competitionId = Number(String(req.params.id ?? '').trim());
    const publicUserId = await getAuthenticatedPublicUserId(req);

    if (!Number.isInteger(competitionId) || competitionId <= 0) {
      res.status(400).json({
        success: false,
        message: 'Valid competition ID is required',
      });
      return;
    }

    if (publicUserId === null) {
      res.status(401).json({
        success: false,
        message: 'Sign in to view your saved picks',
      });
      return;
    }

    const rows = await competitionService.getUserCompetitionPicks(publicUserId, competitionId);
    res.status(200).json({
      success: true,
      message: 'Competition picks retrieved successfully',
      data: rows,
    });
  } catch (error) {
    const isValidation = error instanceof CompetitionValidationError;

    logLevels.error('Failed to load competition picks', {
      competitionId: req.params.id,
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(isValidation ? 400 : 500).json({
      success: false,
      message: isValidation ? (error as Error).message : 'Failed to load competition picks',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

// GET /api/competitions/public/user/:publicUserId/entered
// Returns all competitions a user has entered.
router.get('/public/user/:publicUserId/entered', async (req: Request, res: Response) => {
  try {
    const publicUserId = Number(String(req.params.publicUserId ?? '').trim());

    if (!Number.isInteger(publicUserId) || publicUserId <= 0) {
      res.status(400).json({
        success: false,
        message: 'Valid publicUserId is required',
      });
      return;
    }

    const rows = await competitionService.getCompetitionsEnteredByUser(publicUserId);
    res.status(200).json({
      success: true,
      message: 'Entered competitions retrieved successfully',
      data: rows,
    });
  } catch (error) {
    const isValidation = error instanceof CompetitionValidationError;

    logLevels.error('Failed to load entered competitions', {
      publicUserId: req.params.publicUserId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(isValidation ? 400 : 500).json({
      success: false,
      message: isValidation ? (error as Error).message : 'Failed to load entered competitions',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/public/:id/picks', async (req: Request, res: Response) => {
  try {
    const competitionIdRaw = String(req.params.id ?? '').trim();
    const competitionId = Number(competitionIdRaw);
    if (!Number.isInteger(competitionId) || competitionId <= 0) {
      res.status(400).json({
        success: false,
        message: 'Valid competition ID is required',
      });
      return;
    }

    const publicUserId = await getAuthenticatedPublicUserId(req);
    if (publicUserId === null) {
      res.status(401).json({
        success: false,
        message: 'Sign in to save your picks',
      });
      return;
    }

    const rawPicks = Array.isArray(req.body?.picks) ? (req.body.picks as RawPublicPick[]) : [];
    if (rawPicks.length === 0) {
      res.status(400).json({
        success: false,
        message: 'At least one pick is required',
      });
      return;
    }

    const picksStatus = Number(req.body?.picksStatus);
    if (picksStatus !== -1 && picksStatus !== 1) {
      res.status(400).json({
        success: false,
        message: 'picksStatus must be -1 or 1',
      });
      return;
    }

    const picks = rawPicks.map((pick) => ({
      eventId: Number(pick.eventId),
      predictedWinnerId: toNullableNumber(pick.predictedWinnerId),
      predictedSecondId: toNullableNumber(pick.predictedSecondId),
      predictedThirdId: toNullableNumber(pick.predictedThirdId),
      predictedFourthId: toNullableNumber(pick.predictedFourthId),
    }));

    const result = await competitionService.saveUserCompetitionPicks(publicUserId, competitionId, picks, picksStatus);

    res.status(200).json({
      success: true,
      message: 'Competition picks saved successfully',
      data: result,
    });
  } catch (error) {
    const isValidation = error instanceof CompetitionValidationError;

    logLevels.error('Failed to save competition picks', {
      competitionId: req.params.id,
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(isValidation ? 400 : 500).json({
      success: false,
      message: isValidation ? (error as Error).message : 'Failed to save competition picks',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});


router.post('/createMeet', extractUserId('body'), requireAdmin, async (req: Request, res: Response) => {
    try {
        logLevels.info(`Admin user creating competition`, { 
            userId: req.userId, 
            competitionData: req.body 
        });

        const competitionData: CompetitionData = req.body;
        const competitionId = Number(
          competitionData.comp_id ?? competitionData.id ?? competitionData.competitionId ?? '-1'
        );

        const newID : number = await competitionService.updateCompetition(
          Number.isNaN(competitionId) ? -1 : competitionId,
          competitionData,
          req.userId as string
        );
        
        logLevels.info(`Competition created successfully`, { 
            userId: req.userId, 
            competitionId: newID
        });
        
        res.status(201).json({
            success: true,
            message: 'Competition created successfully',
            data: {
              ...competitionData,
              picksPerEvent: competitionData.picksPerEvent ?? competitionData.picks_per_event ?? 4,
              id: String(newID),
              comp_id: String(newID)
            }
        });

    } catch (error) {
      if (error instanceof CompetitionValidationError) {
        res.status(400).json({
          success: false,
          message: error.message,
          error: error.message,
        });
        return;
      }

        logLevels.error(`Failed to create competition`, { 
            userId: req.userId,
            error: error instanceof Error ? error.message : 'Unknown error'
        });
        
        res.status(500).json({
            success: false,
            message: 'Failed to create competition',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
});

// PUT /api/competitions/update
// Creates or updates a competition (Admin only)
router.put('/update', extractUserId('body'), requireAdmin, async (req: Request, res: Response) => {
    try {
        // At this point, middleware has already verified:
        // 1. userId exists (available as req.userId)
        // 2. User is admin (req.isAdmin = true)
       
        logLevels.info(`Admin user updating competition`, { 
            userId: req.userId, 
          competitionId: req.body.comp_id ?? req.body.competitionId 
        });

        // User is admin, update competition
        const competitionId = Number(req.body.comp_id ?? req.body.id ?? req.body.competitionId ?? '-1');
        const updatedCompetition = await competitionService.updateCompetition(
          Number.isNaN(competitionId) ? -1 : competitionId,
          req.body,
          req.userId as string
        );
        
        logLevels.info(`Competition updated successfully`, { 
            userId: req.userId, 
          competitionId: req.body.comp_id ?? req.body.id ?? req.body.competitionId 
        });
        
        res.status(200).json({
            success: true,
            message: 'Competition updated successfully',
            data: {
              ...req.body,
              picksPerEvent: req.body.picksPerEvent ?? req.body.picks_per_event ?? 4,
              id: String(updatedCompetition),
              comp_id: String(updatedCompetition)
            }
        });

    } catch (error) {
      if (error instanceof CompetitionValidationError) {
        res.status(400).json({
          success: false,
          message: error.message,
          error: error.message,
        });
        return;
      }

        const newOrUpdated = String(req.body.comp_id ?? req.body.id ?? req.body.competitionId) === '-1' ? 'created' : 'updated';
        logLevels.error(`Failed to ${newOrUpdated} competition`, { 
            userId: req.userId,
          competitionId: req.body.comp_id ?? req.body.id ?? req.body.competitionId,
            error: error instanceof Error ? error.message : 'Unknown error'
        });
        
        res.status(500).json({
            success: false,
            message: `Failed to ${newOrUpdated} competition`,
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
});

// POST /api/competitions/query
// Returns competitions filtered by status/search (Admin only)
router.post('/query', extractUserId('body'), requireAdmin, async (req: Request, res: Response) => {
  try {
    const rawStatuses = Array.isArray(req.body?.statuses) ? req.body.statuses : [];
    const statuses = rawStatuses
      .map((value: unknown) => String(value).trim().toLowerCase())
      .filter((value: string): value is CompetitionListStatus => (
        value === 'incomplete' || value === 'upcoming' || value === 'open' || value === 'current' || value === 'completed'
      ));
    const search = String(req.body?.search ?? '').trim();
    const page = Math.max(1, Number(req.body?.page ?? 1));
    const pageSize = Math.max(1, Number(req.body?.pageSize ?? 10));

    const rows = await competitionService.getCompetitionsByFilters({ statuses, search, page, pageSize });

    res.status(200).json({
      success: true,
      message: 'Competitions retrieved successfully',
      data: rows,
    });
  } catch (error) {
    logLevels.error('Failed to query competitions', {
      userId: req.userId,
      error: error instanceof Error ? error.message : 'Unknown error',
      search: req.body?.search,
      statuses: req.body?.statuses,
    });

    res.status(500).json({
      success: false,
      message: 'Failed to query competitions',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

// POST /api/competitions/queryById
// Returns full competition payload for editor by comp_id (Admin only)
router.post('/queryById', extractUserId('body'), requireAdmin, async (req: Request, res: Response) => {
  try {
    const competitionId = String(req.body?.comp_id ?? req.body?.id ?? '').trim();
    if (!competitionId) {
      res.status(400).json({
        success: false,
        message: 'Competition ID is required',
      });
      return;
    }

    const competition = await competitionService.getCompetitionEditorDataById(competitionId);
    if (!competition) {
      res.status(404).json({
        success: false,
        message: 'Competition not found',
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: 'Competition retrieved successfully',
      data: competition,
    });
  } catch (error) {
    logLevels.error('Failed to query competition by ID', {
      userId: req.userId,
      competitionId: req.body?.comp_id ?? req.body?.id,
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(500).json({
      success: false,
      message: 'Failed to query competition',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

// POST /api/competitions/active
// Returns all active competitions (Admin only)
router.post('/active', extractUserId('body'), requireAdmin, async (req: Request, res: Response) => {
  try {
    const rows = await competitionService.getActiveCompetitions();

    res.status(200).json({
      success: true,
      message: 'Active competitions retrieved successfully',
      data: rows,
    });
  } catch (error) {
    logLevels.error('Failed to query active competitions', {
      userId: req.userId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });

    res.status(500).json({
      success: false,
      message: 'Failed to query active competitions',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});



// DELETE /api/competitions/:id
// Delete competition by ID
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    // TODO: Implement service call to delete competition
    // const deleted = await competitionService.deleteCompetition(id);
    
    // if (!deleted) {
    //   return res.status(404).json({
    //     success: false,
    //     message: 'Competition not found'
    //   });
    // }
    
    res.status(200).json({
      success: true,
      message: 'Competition deleted successfully'
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to delete competition',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// GET /api/competitions/:id/events
// Get all events for a specific competition
router.get('/:id/events', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    // TODO: Implement service call to get events for competition
    // const events = await competitionService.getCompetitionEvents(id);
    
    res.status(200).json({
      success: true,
      message: 'Competition events retrieved successfully',
      data: [] // events
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve competition events',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// GET /api/competitions/:id/days
// Get all days for a specific competition
router.get('/:id/days', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    // TODO: Implement service call to get days for competition
    // const days = await competitionService.getCompetitionDays(id);
    
    res.status(200).json({
      success: true,
      message: 'Competition days retrieved successfully',
      data: [] // days
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve competition days',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// PATCH /api/competitions/:id/status
// Update competition status
router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    // TODO: Add validation for status values
    // if (![0, 1, 2].includes(status)) {
    //   return res.status(400).json({
    //     success: false,
    //     message: 'Invalid status value'
    //   });
    // }
    
    // TODO: Implement service call to update competition status
    // const updatedCompetition = await competitionService.updateCompetitionStatus(id, status);
    
    res.status(200).json({
      success: true,
      message: 'Competition status updated successfully',
      data: null // updatedCompetition
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to update competition status',
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;
