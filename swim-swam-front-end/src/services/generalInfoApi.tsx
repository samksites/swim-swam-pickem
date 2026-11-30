type ApiResponse<T> = {
  success: boolean;
  message: string;
  data: T;
  error?: string;
};

export type LiveCompetitionListItem = {
  comp_id: number;
  title: string;
  status: 'incomplete' | 'upcoming' | 'open' | 'current' | 'completed';
  starts_on?: string;
};

export type EnteredOpenCompetitionListItem = LiveCompetitionListItem & {
  picks_status: -1 | 1;
};

export type HomePageCompetitions = {
  competitions: LiveCompetitionListItem[];
  enteredOpenCompetitions: EnteredOpenCompetitionListItem[];
};

export type CompetitionPick = {
  day_title: string; event_id: number; event_title: string; pick_id: number | null;
  first_pick: string | null; second_pick: string | null; third_pick: string | null; fourth_pick: string | null;
  pick_points: Array<number | null>;
};

export type CompetitionOverview = {
  competition: { comp_id: number; title: string; status: 'current' | 'completed'; submitted_entries: number; picks_per_event: number };
  signedIn: boolean;
  myEntry: { user_competition_id: number; total_score: number; rank: number } | null;
  picks: CompetitionPick[];
  leaderboard: Array<{ user_competition_id: number; username: string; total_score: number; rank: number }>;
};

export type PublicEntryPicks = { username: string; picks: CompetitionPick[] };

export type EntryCompetitionSwimmer = {
  id: string;
  name: string;
  time: string;
  placeFinish: number | null;
};

export type EntryCompetitionEvent = {
  id: string;
  title: string;
  eventOrder: number;
  swimmers: EntryCompetitionSwimmer[];
};

export type EntryCompetitionDay = {
  id: string;
  title: string;
  dayOrder: number;
  events: EntryCompetitionEvent[];
};

export type EntryCompetitionData = {
  id: string;
  title: string;
  startDate: string;
  picksPerEvent: number;
  days: EntryCompetitionDay[];
};

export type CompetitionPickInput = {
  eventId: string;
  predictedWinnerId: string | null;
  predictedSecondId: string | null;
  predictedThirdId: string | null;
  predictedFourthId: string | null;
};

export type SaveCompetitionPicksResult = {
  userCompetitionId: number;
  savedCount: number;
};

export type SavedCompetitionPick = {
  eventId: number;
  predictedWinnerId: number | null;
  predictedSecondId: number | null;
  predictedThirdId: number | null;
  predictedFourthId: number | null;
};

export type EnteredCompetitionListItem = {
  comp_id: number;
  title: string;
  status: 'incomplete' | 'upcoming' | 'open' | 'current' | 'completed';
  starts_on?: string;
  entry_date?: string;
};

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';
const COMPETITIONS_API_URL = `${API_BASE_URL}/api/competitions`;

const parseApiResponse = async <T,>(response: Response): Promise<ApiResponse<T>> => {
  const raw = await response.text();
  let payload: ApiResponse<T>;

  try {
    payload = JSON.parse(raw) as ApiResponse<T>;
  } catch {
    const snippet = raw.slice(0, 140).replace(/\s+/g, ' ').trim();
    throw new Error(
      `Expected JSON from API but got non-JSON (${response.status} ${response.statusText}). Response starts with: ${snippet || '<empty>'}`
    );
  }

  if (!response.ok || !payload.success) {
    throw new Error(payload.error || payload.message || 'Request failed');
  }

  return payload;
};

export const generalInfoApi = {
  searchCompetitions: async (search: string, page: number): Promise<{ items: LiveCompetitionListItem[]; totalPages: number }> => {
    const params = new URLSearchParams({ search, page: String(page) });
    const response = await fetch(`${COMPETITIONS_API_URL}/search?${params}`);
    const payload = await parseApiResponse<{ items: LiveCompetitionListItem[]; totalPages: number }>(response);
    return payload.data;
  },

  getPublicEntryPicks: async (competitionId: string, entryId: string): Promise<PublicEntryPicks> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/public/${encodeURIComponent(competitionId)}/entries/${encodeURIComponent(entryId)}/picks`);
    const payload = await parseApiResponse<PublicEntryPicks>(response);
    return payload.data;
  },

  getCompetitionOverview: async (competitionId: string): Promise<CompetitionOverview> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/public/${competitionId}/overview`, {
      credentials: 'include',
    });
    const payload = await parseApiResponse<CompetitionOverview>(response);
    return payload.data;
  },

  getHomePageCompetitions: async (): Promise<HomePageCompetitions> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/home`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const payload = await parseApiResponse<HomePageCompetitions>(response);
    return payload.data;
  },

  getLiveCompetitions: async (): Promise<LiveCompetitionListItem[]> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/live`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const payload = await parseApiResponse<LiveCompetitionListItem[]>(response);
    return payload.data;
  },

  getCompetitionForEntry: async (competitionId: string): Promise<EntryCompetitionData> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/public/${competitionId}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const payload = await parseApiResponse<EntryCompetitionData>(response);
    return payload.data;
  },

  saveCompetitionPicks: async (
    competitionId: string,
    picks: CompetitionPickInput[],
    picksStatus: -1 | 1,
  ): Promise<SaveCompetitionPicksResult> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/public/${competitionId}/picks`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        picks,
        picksStatus,
      }),
    });

    const payload = await parseApiResponse<SaveCompetitionPicksResult>(response);
    return payload.data;
  },

  getSavedCompetitionPicks: async (
    competitionId: string,
  ): Promise<SavedCompetitionPick[]> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/public/${competitionId}/picks`, {
      method: 'GET',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const payload = await parseApiResponse<SavedCompetitionPick[]>(response);
    return payload.data;
  },

  getEnteredCompetitions: async (publicUserId: string): Promise<EnteredCompetitionListItem[]> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/public/user/${publicUserId}/entered`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    const payload = await parseApiResponse<EnteredCompetitionListItem[]>(response);
    return payload.data;
  },
};
