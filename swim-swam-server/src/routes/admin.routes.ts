import { Router, Request, Response } from 'express';
import adminService from '../services/admin.service';
import competitionService, { CompetitionValidationError } from '../services/competition.service';
import { logLevels } from '../services/logger';
import { extractUserId, requireAdmin } from '../middleware/auth.middleware';

const router = Router();

router.use(extractUserId('body'), requireAdmin);

router.post('/users/query', async (req: Request, res: Response) => {
  try {
    const name = String(req.body?.name ?? '').trim();
    const users = await adminService.searchUsersByName(name);

    res.status(200).json({
      success: true,
      message: 'Users retrieved successfully',
      data: users,
    });
  } catch (error) {
    logLevels.error('Failed to query users', {
      userId: req.userId,
      error: error instanceof Error ? error.message : 'Unknown error',
      name: req.body?.name,
    });

    res.status(500).json({
      success: false,
      message: 'Failed to query users',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.post('/users/edit/query', async (req: Request, res: Response) => {
  const userId = Number(req.body?.editedUserId);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    res.status(400).json({ success: false, message: 'Valid user ID is required' });
    return;
  }

  try {
    const user = await adminService.getUserForEdit(userId);
    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }
    res.status(200).json({ success: true, message: 'User retrieved successfully', data: user });
  } catch (error) {
    logLevels.error('Failed to query user for editing', {
      userId: req.userId,
      editedUserId: userId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({ success: false, message: 'Failed to load user' });
  }
});

router.patch('/users/edit', async (req: Request, res: Response) => {
  const userId = Number(req.body?.editedUserId);
  const username = typeof req.body?.username === 'string' ? req.body.username : '';
  const usernameChangeLocked = req.body?.usernameChangeLocked;
  const banned = req.body?.banned;
  if (!Number.isSafeInteger(userId) || userId <= 0 ||
      typeof usernameChangeLocked !== 'boolean' || typeof banned !== 'boolean') {
    res.status(400).json({ success: false, message: 'Invalid user settings' });
    return;
  }

  try {
    const user = await adminService.updateUser(userId, { username, usernameChangeLocked, banned });
    res.status(200).json({ success: true, message: 'User updated successfully', data: user });
  } catch (error) {
    const status = error instanceof Error && (error.name === 'UpdateUsernameError' || error.message === 'User not found')
      ? error.message === 'User not found' ? 404 : 400
      : 500;
    logLevels.error('Failed to update user', {
      userId: req.userId,
      editedUserId: userId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(status).json({
      success: false,
      message: error instanceof Error ? error.message : 'Failed to update user',
    });
  }
});

router.post('/competitions/results/query', async (req: Request, res: Response) => {
  try {
    const competitionId = String(req.body?.competitionId ?? req.body?.comp_id ?? '').trim();
    if (!competitionId) {
      res.status(400).json({ success: false, message: 'Competition ID is required' });
      return;
    }

    const competition = await competitionService.getCompetitionEditorDataById(competitionId);
    if (!competition) {
      res.status(404).json({ success: false, message: 'Competition not found' });
      return;
    }

    const savedResults = await competitionService.getSavedCompetitionResults(Number(competition.id ?? competitionId));

    res.status(200).json({
      success: true,
      message: 'Competition results data retrieved successfully',
      data: { ...competition, results: savedResults },
    });
  } catch (error) {
    logLevels.error('Failed to query competition results', {
      userId: req.userId,
      competitionId: req.body?.competitionId ?? req.body?.comp_id,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(500).json({
      success: false,
      message: 'Failed to query competition results',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.put('/competitions/results', async (req: Request, res: Response) => {
  try {
    const competitionId = Number(req.body?.competitionId ?? req.body?.comp_id);
    if (!Array.isArray(req.body?.results)) {
      res.status(400).json({ success: false, message: 'Results must be an array' });
      return;
    }

    const results = req.body.results.map((result: Record<string, unknown>) => ({
      eventId: Number(result.eventId),
      swimmerId: Number(result.swimmerId),
      placeFinish: result.placeFinish === null || result.placeFinish === '' ? null : Number(result.placeFinish),
      position: result.position === null || result.position === undefined ? null : Number(result.position),
    }));
    const updatedCount = await competitionService.updateCompetitionResults(competitionId, results);

    res.status(200).json({
      success: true,
      message: 'Competition results saved successfully',
      data: { competitionId, updatedCount },
    });
  } catch (error) {
    const isValidation = error instanceof CompetitionValidationError;
    logLevels.error('Failed to save competition results', {
      userId: req.userId,
      competitionId: req.body?.competitionId ?? req.body?.comp_id,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(isValidation ? 400 : 500).json({
      success: false,
      message: isValidation ? error.message : 'Failed to save competition results',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

router.put('/competitions/complete', async (req: Request, res: Response) => {
  try {
    const competitionId = Number(req.body?.competitionId ?? req.body?.comp_id);
    await competitionService.completeCompetition(competitionId);
    res.status(200).json({
      success: true,
      message: 'Competition completed successfully',
      data: { competitionId },
    });
  } catch (error) {
    const isValidation = error instanceof CompetitionValidationError;
    logLevels.error('Failed to complete competition', {
      userId: req.userId,
      competitionId: req.body?.competitionId ?? req.body?.comp_id,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    res.status(isValidation ? 400 : 500).json({
      success: false,
      message: isValidation ? error.message : 'Failed to complete competition',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
});

export default router;