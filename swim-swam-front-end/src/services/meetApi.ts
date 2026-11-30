import type { Day, MeetData } from "@/types/meet";

type ApiResponse<T> = {
  success: boolean;
  message: string;
  data: T;
  error?: string;
};

export type CompetitionListItem = {
  comp_id: number;
  title: string;
  status: 'incomplete' | 'upcoming' | 'open' | 'current' | 'completed';
  starts_on?: string;
  entries_open?: string;
};

export type CompetitionListFilters = {
  statuses: Array<'incomplete' | 'upcoming' | 'open' | 'current' | 'completed'>;
  search?: string;
  page?: number;
  pageSize?: number;
};

export type CompetitionListResponse = {
  items: CompetitionListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type CompetitionEditorResponse = {
  id: string;
  comp_id: string;
  title: string;
  startDate?: string;
  picksPerEvent?: number;
  status: 'incomplete' | 'upcoming' | 'open' | 'current' | 'completed';
  gender: 'm' | 'w' | 'c';
  type: 'scy' | 'scm' | 'lcm';
  days: Day[];
};

export type CompetitionResultsSwimmer = {
  id: string;
  name: string;
  time?: string | null;
  place_finish?: number | null;
};

export type CompetitionResultsEvent = {
  id: string;
  title: string;
  event_order?: number;
  swimmers: CompetitionResultsSwimmer[];
};

export type CompetitionResultsDay = {
  id: string;
  title: string;
  day_order?: number;
  events: CompetitionResultsEvent[];
};

export type CompetitionResultsResponse = {
  id: string;
  title: string;
  picksPerEvent?: number;
  days: CompetitionResultsDay[];
  results?: Array<{ eventId: number; entries: Array<{ place: number; swimmerId: number }> }>;
};

export type CompetitionResultUpdate = {
  eventId: string;
  swimmerId: string;
  placeFinish: number | null;
  position: number | null;
};

export type AdminUserListItem = {
  user_id: number;
  username: string;
  admin: boolean;
  username_change_locked: boolean;
  banned: boolean;
};

export type AdminUser = AdminUserListItem & {
  email: string;
};

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "";
const COMPETITIONS_API_URL = `${API_BASE_URL}/api/competitions`;

const parseApiResponse = async <T>(response: Response): Promise<ApiResponse<T>> => {
  const raw = await response.text();
  let payload: ApiResponse<T>;

  try {
    payload = JSON.parse(raw) as ApiResponse<T>;
  } catch {
    const snippet = raw.slice(0, 140).replace(/\s+/g, " ").trim();
    throw new Error(
      `Expected JSON from API but got non-JSON (${response.status} ${response.statusText}). Response starts with: ${snippet || "<empty>"}`
    );
  }

  if (!response.ok || !payload.success) {
    throw new Error(payload.error || payload.message || "Request failed");
  }
  return payload;
};

export const meetApi = {
  createMeet: async (meetData: MeetData, userId?: string): Promise<MeetData> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/createMeet`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(userId ? { ...meetData, userId } : meetData),
    });

    const payload = await parseApiResponse<MeetData>(response);
    return payload.data;
  },

  updateMeet: async (meetData: MeetData, userId?: string): Promise<MeetData> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/update`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(userId ? { ...meetData, userId } : meetData),
    });

    const payload = await parseApiResponse<MeetData>(response);
    return payload.data;
  },

  getCompetitions: async (
    filters: CompetitionListFilters,
    userId: string,
  ): Promise<CompetitionListResponse> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        userId,
        statuses: filters.statuses,
        search: filters.search ?? '',
        page: filters.page ?? 1,
        pageSize: filters.pageSize ?? 10,
      }),
    });

    const payload = await parseApiResponse<CompetitionListResponse>(response);
    return payload.data;
  },

  getCompetitionById: async (compId: string, userId: string): Promise<CompetitionEditorResponse> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/queryById`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        userId,
        comp_id: compId,
      }),
    });

    const payload = await parseApiResponse<CompetitionEditorResponse>(response);
    return payload.data;
  },

  getActiveCompetitions: async (userId: string): Promise<CompetitionListItem[]> => {
    const response = await fetch(`${COMPETITIONS_API_URL}/active`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ userId }),
    });

    const payload = await parseApiResponse<CompetitionListItem[]>(response);
    return payload.data;
  },

  getCompetitionResults: async (competitionId: string, userId: string): Promise<CompetitionResultsResponse> => {
    const response = await fetch(`${API_BASE_URL}/api/admin/competitions/results/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, competitionId }),
    });

    const payload = await parseApiResponse<CompetitionResultsResponse>(response);
    return payload.data;
  },

  saveCompetitionResults: async (
    competitionId: string,
    results: CompetitionResultUpdate[],
    userId: string,
  ): Promise<{ competitionId: number; updatedCount: number }> => {
    const response = await fetch(`${API_BASE_URL}/api/admin/competitions/results`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, competitionId, results }),
    });

    const payload = await parseApiResponse<{ competitionId: number; updatedCount: number }>(response);
    return payload.data;
  },

  completeCompetition: async (competitionId: string, userId: string): Promise<{ competitionId: number }> => {
    const response = await fetch(`${API_BASE_URL}/api/admin/competitions/complete`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, competitionId }),
    });

    const payload = await parseApiResponse<{ competitionId: number }>(response);
    return payload.data;
  },

  searchUsersByName: async (name: string, userId: string): Promise<AdminUserListItem[]> => {
    const response = await fetch(`${API_BASE_URL}/api/admin/users/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        userId,
        name,
      }),
    });

    const payload = await parseApiResponse<AdminUserListItem[]>(response);
    return payload.data;
  },

  getUserForEdit: async (editedUserId: number, adminUserId: string): Promise<AdminUser> => {
    const response = await fetch(`${API_BASE_URL}/api/admin/users/edit/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: adminUserId, editedUserId }),
    });

    const payload = await parseApiResponse<AdminUser>(response);
    return payload.data;
  },

  updateUser: async (
    user: Pick<AdminUser, 'user_id' | 'username' | 'username_change_locked' | 'banned'>,
    adminUserId: string,
  ): Promise<AdminUser> => {
    const response = await fetch(`${API_BASE_URL}/api/admin/users/edit`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: adminUserId,
        editedUserId: user.user_id,
        username: user.username,
        usernameChangeLocked: user.username_change_locked,
        banned: user.banned,
      }),
    });

    const payload = await parseApiResponse<AdminUser>(response);
    return payload.data;
  },
};