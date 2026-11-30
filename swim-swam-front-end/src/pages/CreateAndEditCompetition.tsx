import React from 'react';
import SwitchLabel from '@/components/Switch';
import Card from '@/components/Card';
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from '@/components/ui/input';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import PlusButton from '@/components/ui/plusButton';
import BlurBackground from '@/components/ui/blurBackground';
import { IoClose } from "react-icons/io5";
import { Combobox } from '@/components/ui/combobox';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import AllEvents from '../components/ui/allEvents';
import { useMeetStore } from "../stores/useMeetStore";
import type { CreateCompetitionProps } from "../types/components";
import { useAlertStore } from '@/stores/useAlertStore';
import checkCompetitionForSubmit, { convertMeetData, formatCompetitionStart, validateCompetitionDates } from '../lib/utils';
import type { MeetData } from '@/types/meet';
import meetJson from "../data/templateMeet.json";
import { meetApi } from '@/services/meetApi';
import type { AdminUser, AdminUserListItem, CompetitionEditorResponse, CompetitionListItem } from '@/services/meetApi';
import events from '@/data/events.json';
import ActivityTracker from '@/components/ActivityTracker';
import HamburgerMenu from '@/components/ui/hamburgerMenu';
import { useNavigate } from 'react-router-dom';

const ADMIN_USER_ID = (import.meta.env.VITE_ADMIN_USER_ID as string | undefined)?.trim() ?? "";

const areAdminUserListsEqual = (a: AdminUserListItem[], b: AdminUserListItem[]): boolean => {
    if (a.length !== b.length) return false;

    for (let index = 0; index < a.length; index++) {
        const left = a[index];
        const right = b[index];
        if (
            left.user_id !== right.user_id ||
            left.username !== right.username ||
            left.admin !== right.admin ||
            left.username_change_locked !== right.username_change_locked ||
            left.banned !== right.banned
        ) {
            return false;
        }
    }

    return true;
};

const ManageUsersView: React.FC = () => {
    const [searchText, setSearchText] = React.useState<string>('');
    const [users, setUsers] = React.useState<AdminUserListItem[]>([]);
    const [loadError, setLoadError] = React.useState<string>('');
    const [currentPage, setCurrentPage] = React.useState<number>(1);
    const [totalPages, setTotalPages] = React.useState<number>(0);
    const [editingUserId, setEditingUserId] = React.useState<number | null>(null);

    React.useEffect(() => {
        setCurrentPage(1);
    }, [searchText]);

    React.useEffect(() => {
        const run = window.setTimeout(async () => {
            if (!ADMIN_USER_ID) {
                const missingIdMessage = 'Missing VITE_ADMIN_USER_ID. Set it in swim-swam-front-end/.env.local';
                setLoadError((prev) => (prev === missingIdMessage ? prev : missingIdMessage));
                setUsers((prev) => (prev.length === 0 ? prev : []));
                setTotalPages((prev) => (prev === 0 ? prev : 0));
                return;
            }

            setLoadError((prev) => (prev === '' ? prev : ''));

            try {
                const allUsers = await meetApi.searchUsersByName(searchText, ADMIN_USER_ID);
                const nextTotalPages = Math.max(1, Math.ceil(allUsers.length / PAGE_SIZE));
                const clampedPage = Math.max(1, Math.min(nextTotalPages, currentPage));
                const start = (clampedPage - 1) * PAGE_SIZE;
                const pageItems = allUsers.slice(start, start + PAGE_SIZE);

                setUsers((prev) => (areAdminUserListsEqual(prev, pageItems) ? prev : pageItems));
                setTotalPages((prev) => (prev === nextTotalPages ? prev : nextTotalPages));
                if (clampedPage !== currentPage) {
                    setCurrentPage(clampedPage);
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Failed to load users';
                setLoadError((prev) => (prev === message ? prev : message));
                setUsers((prev) => (prev.length === 0 ? prev : []));
                setTotalPages((prev) => (prev === 0 ? prev : 0));
            }
        }, 250);

        return () => {
            window.clearTimeout(run);
        };
    }, [searchText, currentPage]);

    if (editingUserId !== null) {
        return (
            <ManageUserEditView
                userId={editingUserId}
                onBack={() => setEditingUserId(null)}
                onSaved={(updatedUser) => {
                    setUsers((previous) => previous.map((user) => (
                        user.user_id === updatedUser.user_id ? updatedUser : user
                    )));
                }}
            />
        );
    }

    const handlePageChange = (nextPage: number) => {
        const clamped = Math.max(1, Math.min(totalPages, nextPage));
        setCurrentPage((prev) => (prev === clamped ? prev : clamped));
    };

    const userRows = users.map((user) => (
        <div
            key={user.user_id}
            className='rounded-md border border-slate-700 bg-slate-900 px-3 py-2 w-full max-w-2xl mx-auto flex items-center justify-between gap-3 min-h-12'
            data-user-id={user.user_id}
        >
            <div className='text-white font-semibold min-w-0 truncate text-sm'>
                {user.username}
            </div>
            <div className='text-xs text-slate-300 whitespace-nowrap'>
                {user.admin ? 'Admin' : 'Regular user'}
            </div>
            <Button
                type='button'
                variant='outline'
                className='cursor-pointer border-slate-700 bg-slate-800 text-white hover:bg-slate-700 h-8 px-3 text-xs'
                onClick={() => setEditingUserId(user.user_id)}
            >
                Edit
            </Button>
        </div>
    ));

    return (
        <div className='flex flex-col w-full h-full min-h-[70vh] text-white'>
            <div className='flex flex-row justify-center items-center w-full mt-8 mb-8 px-6'>
                <Input
                    className='w-full max-w-xl border-slate-700 bg-slate-900 text-white placeholder:text-slate-400'
                    placeholder='Search for users'
                    value={searchText}
                    onChange={(event) => setSearchText(event.target.value)}
                />
            </div>

            <div className='flex-1'>
                <ScrollArea className='w-full max-w-3xl mx-auto rounded-md border border-slate-700 bg-slate-900 h-[52vh] max-h-[calc(100vh-260px)] min-h-[260px] px-3 py-3'>
                    <div className='w-full flex flex-col gap-2'>
                        {userRows}
                    </div>
                </ScrollArea>
                {loadError ? <p className='text-center text-red-300 mt-2'>{loadError}</p> : null}
                {!loadError && userRows.length === 0 ? (
                    <p className='text-center text-gray-300 mt-2'>No users match your search.</p>
                ) : null}
            </div>

            {totalPages > 1 ? (
                <div className='mt-auto pt-3'>
                    <Pagination>
                        <PaginationContent>
                            <PaginationItem>
                                <PaginationPrevious
                                    className='text-blue-400'
                                    href="#"
                                    onClick={(event) => {
                                        event.preventDefault();
                                        handlePageChange(currentPage - 1);
                                    }}
                                />
                            </PaginationItem>
                            {Array.from({ length: totalPages }, (_, index) => {
                                const pageNumber = index + 1;
                                return (
                                    <PaginationItem key={pageNumber}>
                                        <PaginationLink
                                            className='text-blue-400'
                                            href="#"
                                            isActive={pageNumber === currentPage}
                                            onClick={(event) => {
                                                event.preventDefault();
                                                handlePageChange(pageNumber);
                                            }}
                                        >
                                            {pageNumber}
                                        </PaginationLink>
                                    </PaginationItem>
                                );
                            })}
                            <PaginationItem>
                                <PaginationNext
                                    className='text-blue-400'
                                    href="#"
                                    onClick={(event) => {
                                        event.preventDefault();
                                        handlePageChange(currentPage + 1);
                                    }}
                                />
                            </PaginationItem>
                        </PaginationContent>
                    </Pagination>
                </div>
            ) : null}
        </div>
    );
};

const ManageUserEditView: React.FC<{
    userId: number;
    onBack: () => void;
    onSaved: (user: AdminUser) => void;
}> = ({ userId, onBack, onSaved }) => {
    const [user, setUser] = React.useState<AdminUser | null>(null);
    const [username, setUsername] = React.useState('');
    const [usernameChangeLocked, setUsernameChangeLocked] = React.useState(false);
    const [banned, setBanned] = React.useState(false);
    const [loadError, setLoadError] = React.useState('');
    const [saveError, setSaveError] = React.useState('');
    const [successMessage, setSuccessMessage] = React.useState('');
    const [isLoading, setIsLoading] = React.useState(true);
    const [isSaving, setIsSaving] = React.useState(false);

    React.useEffect(() => {
        if (!ADMIN_USER_ID) {
            setLoadError('Missing VITE_ADMIN_USER_ID. Set it in swim-swam-front-end/.env.local');
            setIsLoading(false);
            return;
        }

        void meetApi.getUserForEdit(userId, ADMIN_USER_ID)
            .then((loadedUser) => {
                setUser(loadedUser);
                setUsername(loadedUser.username);
                setUsernameChangeLocked(loadedUser.username_change_locked);
                setBanned(loadedUser.banned);
            })
            .catch((error: unknown) => {
                setLoadError(error instanceof Error ? error.message : 'Failed to load user');
            })
            .finally(() => setIsLoading(false));
    }, [userId]);

    const handleSave = async () => {
        if (!user || !ADMIN_USER_ID) return;
        const trimmedUsername = username.trim();
        if (!trimmedUsername) {
            setSaveError('Username is required');
            return;
        }

        setSaveError('');
        setSuccessMessage('');
        setIsSaving(true);
        try {
            const updatedUser = await meetApi.updateUser({
                user_id: user.user_id,
                username: trimmedUsername,
                username_change_locked: usernameChangeLocked,
                banned,
            }, ADMIN_USER_ID);
            setUser(updatedUser);
            setUsername(updatedUser.username);
            setUsernameChangeLocked(updatedUser.username_change_locked);
            setBanned(updatedUser.banned);
            onSaved(updatedUser);
            setSuccessMessage('User updated successfully.');
        } catch (error) {
            setSaveError(error instanceof Error ? error.message : 'Failed to update user');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className='mx-auto flex w-full max-w-2xl flex-col gap-5 px-6 py-8 text-white'>
            <Button type='button' variant='ghost' className='w-fit cursor-pointer text-slate-200 hover:text-white' onClick={onBack}>
                ← Back to users
            </Button>
            <h2 className='text-2xl font-semibold'>Edit user</h2>
            {isLoading ? <p className='text-slate-300'>Loading user...</p> : null}
            {loadError ? <p className='text-red-300'>{loadError}</p> : null}
            {!isLoading && !loadError && user ? (
                <div className='rounded-md border border-slate-700 bg-slate-900 p-5'>
                    <p className='mb-4 text-sm text-slate-400'>{user.email}</p>
                    <label className='mb-2 block text-sm font-medium' htmlFor='admin-edit-username'>Username</label>
                    <Input
                        id='admin-edit-username'
                        className='border-slate-700 bg-slate-950 text-white'
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        maxLength={30}
                    />
                    <label className='mt-5 flex cursor-pointer items-center gap-3 text-sm'>
                        <input
                            type='checkbox'
                            checked={usernameChangeLocked}
                            onChange={(event) => setUsernameChangeLocked(event.target.checked)}
                            className='h-4 w-4 cursor-pointer accent-blue-600'
                        />
                        Prevent this user from changing their username
                    </label>
                    <label className='mt-4 flex cursor-pointer items-center gap-3 text-sm'>
                        <input
                            type='checkbox'
                            checked={banned}
                            onChange={(event) => setBanned(event.target.checked)}
                            className='h-4 w-4 cursor-pointer accent-red-600'
                        />
                        Ban this user
                    </label>
                    {saveError ? <p className='mt-4 text-red-300'>{saveError}</p> : null}
                    {successMessage ? <p className='mt-4 text-green-300'>{successMessage}</p> : null}
                    <Button type='button' className='mt-6 cursor-pointer' onClick={() => void handleSave()} disabled={isSaving}>
                        {isSaving ? 'Saving...' : 'Save changes'}
                    </Button>
                </div>
            ) : null}
        </div>
    );
};
const PAGE_SIZE = 10;
type CompetitionFilterStatus = 'incomplete' | 'upcoming' | 'open' | 'current' | 'completed';

const mapCompetitionStatusToCardNumber = (status: CompetitionFilterStatus): number => {
    if (status === 'incomplete') return -1;
    if (status === 'upcoming') return 0;
    if (status === 'open') return 1;
    if (status === 'current') return 1;
    return 2;
};

const mapCompetitionStatusToMeetStatus = (status: CompetitionFilterStatus): number => {
    if (status === 'incomplete') return -1;
    if (status === 'upcoming') return 0;
    if (status === 'open') return 1;
    if (status === 'current') return 2;
    return 3;
};

const getEventsCatalogKey = (gender: 'm' | 'w' | 'c', type: 'scy' | 'scm' | 'lcm'): keyof typeof events => {
    if (gender === 'w') return `womens${type}` as keyof typeof events;
    return `mens${type}` as keyof typeof events;
};

const buildAllEventsMap = (gender: 'm' | 'w' | 'c', type: 'scy' | 'scm' | 'lcm', days: CompetitionEditorResponse['days']): Map<string, boolean> => {
    const eventKey = getEventsCatalogKey(gender, type);
    const allEventsMap = new Map<string, boolean>(
        Object.keys(events[eventKey]).map((eventName) => [eventName, true])
    );

    for (const day of days) {
        for (const event of day.events) {
            if (allEventsMap.has(event.title)) {
                allEventsMap.set(event.title, false);
            }
        }
    }

    return allEventsMap;
};

const competitionToMeetData = (competition: CompetitionEditorResponse): MeetData => {
    const normalizedDays = competition.days.map((day) => ({
        ...day,
        events: day.events.map((event) => ({
            ...event,
            swimmers: event.swimmers.map((swimmer) => ({
                ...swimmer,
                time: swimmer.time ?? '',
            })),
        })),
    }));

    return {
        id: String(competition.id),
        title: competition.title,
        type: competition.type,
        status: mapCompetitionStatusToMeetStatus(competition.status),
        startDate: competition.startDate ?? '',
        picksPerEvent: competition.picksPerEvent ?? 4,
        gender: competition.gender,
        daysTitle: normalizedDays.map((day) => day.title),
        days: normalizedDays,
        seedTimes: true,
        allEvents: buildAllEventsMap(competition.gender, competition.type, normalizedDays),
    };
};

const areCompetitionListsEqual = (a: CompetitionListItem[], b: CompetitionListItem[]): boolean => {
    if (a.length !== b.length) return false;

    for (let i = 0; i < a.length; i++) {
        const left = a[i];
        const right = b[i];
        if (
            left.comp_id !== right.comp_id ||
            left.title !== right.title ||
            left.status !== right.status ||
            left.starts_on !== right.starts_on ||
            left.entries_open !== right.entries_open
        ) {
            return false;
        }
    }

    return true;
};

/**
 * Component to create and edit competitions
 * @returns primary content of the page
 */
const CreateAndEditCompetition: React.FC = () => {
    const [activeTab, setActiveTab] = React.useState<number>(1);

    // This function is used to change the active tab when a tab is clicked
    // It updates the state with the index of the clicked tab
    const handleTabChange = (index: number) => {
        setActiveTab(index);
    };

    const tabsCss = "w-25 text-[8px] text-white hover:bg-slate-800 data-[state=active]:bg-white data-[state=active]:text-black md:w-40 md:text-[14px]"
    
    let content;
    if(activeTab === 0) {
        content = <ViewCompetitions />;
    } else if (activeTab === 2) {
        content = <ViewCompetitions liveOnly={true} />;
    } else if (activeTab === 4) {
        content = <ViewCompetitions incompleteOnly={true} />;
    } else if (activeTab === 3) {
        content = <ManageUsersView />;
    } else{
        content = <CreateCompetition  id ={"-1"}/>;
    }

    return (
        <div className='relative min-h-screen w-full bg-slate-950 text-white'>
            <ActivityTracker />
            <HamburgerMenu />

            <div className='w-full pt-8 px-6 text-center'>
                <h1 className='text-4xl font-semibold'>Competition management</h1>
            </div>

            <div className='flex flex-row justify-center items-center w-full mt-8 mb-4 px-6'>
                <Tabs defaultValue="create" className="w-full max-w-3xl justify-center items-center">
                    <TabsList className='h-auto w-full flex-wrap justify-center gap-1 border border-slate-700 bg-slate-900 p-1'>
                        <TabsTrigger className={tabsCss} onClick={() => handleTabChange(1)} value="create">Create competitions</TabsTrigger>
                        <TabsTrigger className={tabsCss} onClick={() => handleTabChange(4)} value="editIncomplete">Edit competitions</TabsTrigger>
                        <TabsTrigger className={tabsCss} onClick={() => handleTabChange(2)} value="updateLive">Live competitions</TabsTrigger>
                        <TabsTrigger className={tabsCss} onClick={() => handleTabChange(0)} value="editComps">Search competitions</TabsTrigger>
                        <TabsTrigger className={tabsCss} onClick={() => handleTabChange(3)} value="password">Manage users</TabsTrigger>
                    </TabsList>
                </Tabs>
            </div>

            <div className='mx-6 border-b border-slate-800' />
            { content }
        </div>
    );
        
           
};



// ViewCompetitions component to display all the competitions
const ViewCompetitions: React.FC<{ liveOnly?: boolean; incompleteOnly?: boolean }> = ({ liveOnly = false, incompleteOnly = false }) => {
    const navigate = useNavigate();
    const [searchText, setSearchText] = React.useState<string>('');
    const [showActiveCompetitions, setShowActiveCompetitions] = React.useState<boolean>(false);
    const [showOpenCompetitions, setShowOpenCompetitions] = React.useState<boolean>(false);
    const [showUnfinishedCompetitions, setShowUnfinishedCompetitions] = React.useState<boolean>(true);
    const [showUpcomingCompetitions, setShowUpcomingCompetitions] = React.useState<boolean>(false);
    const [competitions, setCompetitions] = React.useState<CompetitionListItem[]>([]);
    const [loadError, setLoadError] = React.useState<string>('');
    const [currentPage, setCurrentPage] = React.useState<number>(1);
    const [totalPages, setTotalPages] = React.useState<number>(0);
    const [isEditorOpen, setIsEditorOpen] = React.useState<boolean>(false);

    const setMeetData = useMeetStore((state) => state.setMeetData);

    const setAlert = useAlertStore((state) => state.setAlert);

    React.useEffect(() => {
        setCurrentPage(1);
    }, [searchText, showActiveCompetitions, showOpenCompetitions, showUnfinishedCompetitions, showUpcomingCompetitions]);

    React.useEffect(() => {
        const statuses: CompetitionFilterStatus[] = [];
        if (incompleteOnly) {
            statuses.push('incomplete');
        } else if (!liveOnly) {
            if (showUnfinishedCompetitions) statuses.push('incomplete');
            if (showUpcomingCompetitions) statuses.push('upcoming');
            if (showOpenCompetitions) statuses.push('open');
            if (showActiveCompetitions) statuses.push('current');
        }

        const run = window.setTimeout(async () => {
            if (!ADMIN_USER_ID) {
                const missingIdMessage = 'Missing VITE_ADMIN_USER_ID. Set it in swim-swam-front-end/.env.local';
                setLoadError((prev) => (prev === missingIdMessage ? prev : missingIdMessage));
                setCompetitions((prev) => (prev.length === 0 ? prev : []));
                setTotalPages((prev) => (prev === 0 ? prev : 0));
                return;
            }

            setLoadError((prev) => (prev === '' ? prev : ''));

            try {
                if (liveOnly) {
                    const allActive = await meetApi.getActiveCompetitions(ADMIN_USER_ID);
                    const normalizedSearch = searchText.trim().toLowerCase();
                    const filtered = normalizedSearch.length > 0
                        ? allActive.filter((competition) => competition.title.toLowerCase().includes(normalizedSearch))
                        : allActive;

                    const nextTotalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
                    const clampedPage = Math.max(1, Math.min(nextTotalPages, currentPage));
                    const start = (clampedPage - 1) * PAGE_SIZE;
                    const pageItems = filtered.slice(start, start + PAGE_SIZE);

                    setCompetitions((prev) => (areCompetitionListsEqual(prev, pageItems) ? prev : pageItems));
                    setTotalPages((prev) => (prev === nextTotalPages ? prev : nextTotalPages));
                    if (clampedPage !== currentPage) {
                        setCurrentPage(clampedPage);
                    }
                } else {
                    const result = await meetApi.getCompetitions({
                        statuses,
                        search: searchText,
                        page: currentPage,
                        pageSize: PAGE_SIZE,
                    }, ADMIN_USER_ID);

                    setCompetitions((prev) => (areCompetitionListsEqual(prev, result.items) ? prev : result.items));
                    setTotalPages((prev) => (prev === result.totalPages ? prev : result.totalPages));
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Failed to load competitions';
                setLoadError((prev) => (prev === message ? prev : message));
                setCompetitions((prev) => (prev.length === 0 ? prev : []));
                setTotalPages((prev) => (prev === 0 ? prev : 0));
            }
        }, 250);

        return () => {
            window.clearTimeout(run);
        };
    }, [searchText, showActiveCompetitions, showOpenCompetitions, showUnfinishedCompetitions, showUpcomingCompetitions, currentPage, liveOnly, incompleteOnly]);

    const closeEditor = () => {
        setIsEditorOpen(false);
    };

    const handleEditCompetition = async (competitionId: string) => {
        if (!ADMIN_USER_ID) {
            setAlert?.({
                show: true,
                message: 'Missing VITE_ADMIN_USER_ID. Set it in swim-swam-front-end/.env.local',
                confirmAction: () => {},
            });
            return;
        }

        try {
            const competitionData = await meetApi.getCompetitionById(competitionId, ADMIN_USER_ID);
            setMeetData(competitionToMeetData(competitionData));
            setIsEditorOpen(true);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Failed to load competition';
            setAlert?.({
                show: true,
                message,
                confirmAction: () => {},
            });
        }
    };

    const cards = competitions.map((competition) => (
        <div key={competition.comp_id} className='flex flex-col items-center gap-2'>
            <Card
                id={String(competition.comp_id)}
                title={competition.title}
                type='editPage'
                status={mapCompetitionStatusToCardNumber(competition.status)}
                dates={[
                    ['Starts / entries close:', formatCompetitionStart(competition.starts_on)],
                ]}
                editable={competition.status === 'incomplete' || competition.status === 'upcoming'}
                onEditCompetition={handleEditCompetition}
            />
            {incompleteOnly ? null : (
                <Button
                    type='button'
                    variant='outline'
                    className='cursor-pointer border-slate-700 bg-slate-900 text-white hover:bg-slate-800'
                    onClick={() => navigate(`/adminPage/results/${competition.comp_id}`)}
                >
                    Edit
                </Button>
            )}
        </div>
    ));

    const handlePageChange = (nextPage: number) => {
        const clamped = Math.max(1, Math.min(totalPages, nextPage));
        setCurrentPage((prev) => (prev === clamped ? prev : clamped));
    };

    return (
            <div className='flex flex-col w-full h-full min-h-[70vh] text-white'>

            <div className='flex flex-row justify-center items-center w-full mt-8 mb-8 px-6'>
             <Input
                className='w-full max-w-xl border-slate-700 bg-slate-900 text-white placeholder:text-slate-400'
                placeholder='Search for competitions'
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
             />
            </div>
           

            {liveOnly || incompleteOnly ? null : (
                <div className='flex flex-row justify-center flex-wrap gap-2 w-full px-6'>
                    <SwitchLabel
                        label='Show active competitions'
                        checked={showActiveCompetitions}
                        onCheckedChange={setShowActiveCompetitions}
                        id='show-active-competitions'
                    />
                    <SwitchLabel
                        label='Show unfinished competitions'
                        checked={showUnfinishedCompetitions}
                        onCheckedChange={setShowUnfinishedCompetitions}
                        id='show-unfinished-competitions'
                    />
                    <SwitchLabel
                        label='Show upcoming competitions'
                        checked={showUpcomingCompetitions}
                        onCheckedChange={setShowUpcomingCompetitions}
                        id='show-upcoming-competitions'
                    />
                    <SwitchLabel
                        label='Show open competitions'
                        checked={showOpenCompetitions}
                        onCheckedChange={setShowOpenCompetitions}
                        id='show-open-competitions'
                    />
                </div>
            )}
            <div className='flex-1'>
                <div className='flex flex-row justify-center gap-4 flex-wrap w-full px-6'>
                    {cards}
                </div>
                {loadError ? <p className='text-center text-red-300 mt-2'>{loadError}</p> : null}
                {!loadError && cards.length === 0 ? (
                    <p className='text-center text-gray-300 mt-2'>No competitions match your filters.</p>
                ) : null}
            </div>
            {totalPages > 1 ? (
                <div className='mt-auto pt-3'>
                    <Pagination>
                        <PaginationContent className=''>
                            <PaginationItem>
                                <PaginationPrevious
                                    className='text-blue-400'
                                    href="#"
                                    onClick={(event) => {
                                        event.preventDefault();
                                        handlePageChange(currentPage - 1);
                                    }}
                                />
                            </PaginationItem>
                            {Array.from({ length: totalPages }, (_, index) => {
                                const pageNumber = index + 1;
                                return (
                                    <PaginationItem key={pageNumber}>
                                        <PaginationLink
                                            className='text-blue-400'
                                            href="#"
                                            isActive={pageNumber === currentPage}
                                            onClick={(event) => {
                                                event.preventDefault();
                                                handlePageChange(pageNumber);
                                            }}
                                        >
                                            {pageNumber}
                                        </PaginationLink>
                                    </PaginationItem>
                                );
                            })}
                            <PaginationItem>
                                <PaginationNext
                                    className='text-blue-400'
                                    href="#"
                                    onClick={(event) => {
                                        event.preventDefault();
                                        handlePageChange(currentPage + 1);
                                    }}
                                />
                            </PaginationItem>
                        </PaginationContent>
                    </Pagination>
                </div>
            ) : null}

            {isEditorOpen ? (
                <>
                    <div className='absolute top-0 left-0 z-2 w-full h-full flex justify-center items-start pt-8'>
                        <CompetitionEditor onClick={closeEditor} />
                    </div>
                    <BlurBackground zIndex={1} />
                </>
            ) : null}

        </div>
    );
}

/**
 * This component is used to create a new competition.
 * @returns Component to create a new competition
 */


const CreateCompetition: React.FC<CreateCompetitionProps> = () => {

     type MeetStoreState = {
        setMeetData: (data: MeetData) => void;
    }

    
    const [competition, setCompetition] = React.useState<React.ReactNode>(null);
    const [isBlurred, setIsBlurred] = React.useState<boolean>(false);
    const setMeet = useMeetStore((state: MeetStoreState) => state.setMeetData);


    const handleClose = () => {
        setCompetition(null);
        setIsBlurred(false);
    };
    return (
        <div className='flex flex-col justify-center items-center w-full h-full'>
            {competition === null ? (
                <PlusButton
                    onClick={() => {
                        setCompetition(<CompetitionEditor  onClick={handleClose} />);
                        setIsBlurred(true);
                        setMeet(convertMeetData(meetJson))
                    }}
                    txt={"Create new competition"}
                />
            ) : (
                <CompetitionEditor onClick={handleClose} />
            )}
            {isBlurred && <BlurBackground zIndex={1} />}
        </div>
    );
}

// CompetitionEditorEventSettings component to handle the settings for the competition for the event editor
const CompetitionEditorEventSettings: React.FC = () => {

    type MeetStoreState = {
        meetData: {
            title: string; // title of the meet
            type: string; // type can be 'scy', 'scm', or 'lcm'
            gender: string; // gender can be 'c', 'w', or 'm'
            startDate: string;
            picksPerEvent: number;
            // add other properties if needed
        };
        updateDistance?: (distance: string) => void;
        updateGender?: (gender: string) => void;
        updateTitle?: (title: string) => void;
        updateStartDate?: (date: string) => void;
        updatePicksPerEvent?: (picksPerEvent: number) => void;
    }
    const meetType: string = useMeetStore((state: MeetStoreState) => state.meetData.type);
    const meetTitle: string = useMeetStore((state: MeetStoreState) => state.meetData.title);
    const meetGender: string = useMeetStore((state: MeetStoreState) => state.meetData.gender);
    const meetStartDate: string = useMeetStore((state: MeetStoreState) => state.meetData.startDate);
    const picksPerEvent: number = useMeetStore((state: MeetStoreState) => state.meetData.picksPerEvent);
    const setMeetTitle = useMeetStore((state: MeetStoreState) => state.updateTitle);
    const setMeetDistance = useMeetStore((state: MeetStoreState) => state.updateDistance);
    const setMeetGender = useMeetStore((state: MeetStoreState) => state.updateGender);
    const setStartDate = useMeetStore((state: MeetStoreState) => state.updateStartDate);
    const setPicksPerEvent = useMeetStore((state: MeetStoreState) => state.updatePicksPerEvent);

    return (
        <div className='flex flex-col justify-center items-center w-full h-full'>
            <div className='flex flex-col justify-center items-center w-full'>
                    <h2 className='text-2xl text-center mt-6   text-white'>
                        Competition title   
                    </h2>
                    <Input onChange={(e) => setMeetTitle?.(e.target.value)} value={meetTitle} placeholder={"Enter meet title"} className=' mt-5 -mb-4 w-100 bg-white text-black'/>
                </div>
                
        
        <div className='flex flex-col items-center w-full gap-7 mt-10 mb-4'>
            <div className="flex flex-col items-center gap-2">
                <h3 className="text-center font-semibold text-white">Distance</h3>
                <Combobox
                    options={[
                        { value: 'scy', label: 'Short course yards' },
                        { value: 'scm', label: 'Short course meters' },
                        { value: 'lcm', label: 'Long course meters' }
                    ]}
                    baseValue={meetType}
                    action={setMeetDistance}
                />
            </div>
            <div className="flex flex-col items-center gap-2">
                <h3 className="text-center font-semibold text-white">Gender</h3>
                <Combobox options={[
                    { value: 'c', label: 'Combined' },
                    { value: 'w', label: 'Women' },
                    { value: 'm', label: 'Men' }
                ]}
                    baseValue={meetGender}
                    action={setMeetGender}
                />
            </div>
            <div className="flex flex-col items-center gap-2">
                <h3 className="text-center font-semibold text-white">Picks per event</h3>
                <Combobox
                    options={[
                        { value: '1', label: '1 swimmer' },
                        { value: '2', label: '2 swimmers' },
                        { value: '3', label: '3 swimmers' },
                        { value: '4', label: '4 swimmers' }
                    ]}
                    baseValue={String(picksPerEvent ?? 4)}
                    action={(value) => setPicksPerEvent?.(Number(value))}
                />
            </div>
            <div className='flex flex-col items-center gap-2'>
                <label htmlFor='competition-start' className='text-center font-semibold text-white'>Competition start and entry deadline (Eastern Time)</label>
                <Input id='competition-start' type='datetime-local' step='60' value={meetStartDate}
                    onChange={(event) => setStartDate?.(event.target.value)} className='w-auto bg-white text-black' />
            </div>
        </div>
        </div>
    );
}


// EditEvent component to handle individual event editing
const EditEvent: React.FC<{ dayNumber: number; eventNumber: number; clickBack?: () => void }> = ({ dayNumber, eventNumber, clickBack }) => {


    const event = useMeetStore((state) => state.meetData.days[dayNumber].events[eventNumber]);

    return(
        <div>
            <Card title={event.title} type={'swimmers'} clickEvent={clickBack} index={dayNumber} eventIndex={eventNumber} swimmers={event.swimmers.map(swimmer => swimmer.name)} />
        </div>
    );
}

/**
 * A component to display the events for the competition editor or swimmers.
 * @returns Component to display the events for the competition editor or swimmers
 */

interface CompetitionEditorEventsProps {
    handleAddEvent?: (toggle: boolean, index: number) => void;
    backArrow:() => void;
    hideButtons: () => void;
}

const CompetitionEditorEvents: React.FC<CompetitionEditorEventsProps> = ({ handleAddEvent, backArrow, hideButtons }) => {

    const [editSwimmers, setEditSwimmers] = React.useState<React.ReactNode>(null);
    const [displayEvents, setDisplayEvents] = React.useState<boolean>(true);

      type Swimmer = {
        name: string;
        time: string;
        // add other swimmer properties as needed
    };

    type Event = {
        id: string;
        title: string;
        swimmers: Swimmer[];
        // add other event properties as needed
    };

    type Day = {
        id: string;
        events: Event[];
        title: string;
        // add other day properties as needed
    };

    type MeetStoreState = {
        meetData: {
            days: Day[];
        };
    };
    

    const editEvent = (day: number, event: number) => {
        setEditSwimmers(<EditEvent  clickBack={() =>{backArrow(); setDisplayEvents(true)}} dayNumber={day} eventNumber={event} />);
        setDisplayEvents(false);
        hideButtons();
    };


    let days: React.ReactNode = null;
    // Get the meet data from the store
    const meetDays: Day[] = useMeetStore((state: MeetStoreState) => state.meetData.days);
    // Map through the meetDays to create a Card for each day
    // Each Card will display the title of the day and will be clickable to edit the event
    if(displayEvents) {
        days = meetDays.map((day, index) => {

            return (
                <Card key={day.id ?? String(index)} clickEvent={editEvent} handleAddEvent={handleAddEvent} index={index} title={day.title} type={'eventPage'} id={day.id} />
            );
        });
    }

    return(
        <div className='flex flex-wrap justify-center'>
            {displayEvents ? days : editSwimmers}
        </div>
    );
}


interface CompetitionEditorProps {
    new?: boolean;
    onClick?: () => void;
}

const CompetitionEditor: React.FC<CompetitionEditorProps> = ({onClick }) => {

    type MeetStoreState = {
        addDay: () => void;
    }

    // State to manage the active tab in the competition editor
    // It can be either the event settings, events, or edit JSON tab
    const [activeTab, setActiveTab] = React.useState<React.ReactNode>(<CompetitionEditorEventSettings />);
    const [addEvent, setAddEvent] = React.useState<boolean>(false);
    const [showButtons, setShowButtons] = React.useState<boolean>(false);
    const [whichTab, setWhichTab] = React.useState<string>("eventSettings");
    const [editDayIndex, setEditDayIndex] = React.useState<number>(-1);
    

    const addDay = useMeetStore((state: MeetStoreState) => state.addDay);


    const meetData = useMeetStore((state) => state.meetData);

    const persistMeet = async (nextStatus?: number): Promise<void> => {
        const meetDataToSave: MeetData = {
            ...meetData,
            status: nextStatus ?? meetData.status,
        };

        if (meetData.id === "-1") {
            const savedMeet = await meetApi.createMeet(meetDataToSave, ADMIN_USER_ID);
            useMeetStore.getState().setMeetData(savedMeet);
        } else {
            const updatedMeet = await meetApi.updateMeet(meetDataToSave, ADMIN_USER_ID);
            useMeetStore.getState().setMeetData(updatedMeet);
        }
    };

    const saveMeet = async () => {
        try {
            if (!ADMIN_USER_ID) {
                throw new Error('Missing VITE_ADMIN_USER_ID. Set it in swim-swam-front-end/.env.local');
            }

            const dateValidation = validateCompetitionDates(meetData.startDate);
            if (!dateValidation.valid) {
                setAlert?.({
                    show: true,
                    message: dateValidation.message,
                    confirmAction: () => {},
                });
                return;
            }

            await persistMeet();
            setAlert?.({
                show: true,
                message: "Competition saved successfully.",
                confirmAction: () => {},
            });
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : "Unknown save error";
            console.error("Error saving meet:", errorMessage);
            setAlert?.({
                show: true,
                message: `Failed to save competition: ${errorMessage}`,
                confirmAction: () => {},
            });
        }
    };

    const submitCompetitionAsOpen = async () => {
        try {
            if (!ADMIN_USER_ID) {
                throw new Error('Missing VITE_ADMIN_USER_ID. Set it in swim-swam-front-end/.env.local');
            }

            const currentMeetData = useMeetStore.getState().meetData;
            const dateValidation = validateCompetitionDates(currentMeetData.startDate);
            const submitValidation = checkCompetitionForSubmit(currentMeetData);
            if (!dateValidation.valid || !submitValidation.valid) {
                setAlert?.({
                    show: true,
                    message: !dateValidation.valid ? dateValidation.message : submitValidation.message,
                    confirmAction: () => {},
                });
                return;
            }

            await persistMeet(1);
            setAlert?.({
                show: true,
                message: "Competition submitted successfully. Status set to open, and users can now enter the meet.",
                confirmAction: () => {
                    onClick?.();
                },
            });
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : "Unknown submit error";
            setAlert?.({
                show: true,
                message: `Failed to submit competition: ${errorMessage}`,
                confirmAction: () => {},
            });
        }
    };

    /**
     * Handle the addition of a new event.
     * @param toggle - Whether to show or hide the add event form.
     */
    const handleAddEvent = (toggle: boolean, index: number) => {
        setShowButtons(true);
        setAddEvent(toggle);
        if(index !== -1){
        setEditDayIndex(index)
        }
    };

    const setAlert = useAlertStore((state) => state.setAlert);

    const exitAlert = {
        show: true,
        message: "Are you sure you want to exit before saving changes?",
        confirmAction: () => {
            onClick?.();
        },
    };

    const handleBackArrowClick = () => {
        setAddEvent(false);
        setShowButtons(false);
    };  

    const handleSubmitCompetition = () => {
        const meetData = useMeetStore.getState().meetData;

        const dateValidation = validateCompetitionDates(meetData.startDate);
        if (!dateValidation.valid) {
            setAlert?.({
                show: true,
                message: dateValidation.message,
                confirmAction: () => {},
            });
            return;
        }

        const submitValidation = checkCompetitionForSubmit(meetData);

        if (submitValidation.valid) {
            setAlert?.({
                show: true,
                message: 'Submitting will prevent further changes and allow users to start entering the meet. Do you want to continue?',
                confirmAction: () => {
                    void submitCompetitionAsOpen();
                },
            });
        } else {
            // Show an error message
            setAlert?.({
                show: true,
                message: submitValidation.message,
                confirmAction: () => {
                    onClick?.();
                },
            });
        }
    };


    return (
        <div className='relative z-2 flex flex-col items-center min-h-80 rounded-md border border-slate-700 bg-slate-900 w-11/12 max-w-5xl sm:min-h-150 h-auto mb-10 px-4 sm:px-8'>
            <IoClose
                className="absolute top-3 left-3 cursor-pointer text-blue-500 transition-transform duration-150 hover:scale-110"
                size={32}
                onClick={() => setAlert?.(exitAlert)}
            />
            <h2 className='text-2xl text-center mt-4 mb-4 text-white'>
                {addEvent ? "" : "Edit Competition"}
            </h2>
            {addEvent ? (
                <AllEvents dayIndex={editDayIndex} backArrow={handleBackArrowClick}/>
            ) : <Tabs defaultValue={whichTab} className="w-[400px] justify-center items-center">
                    {showButtons  ? null : (
                        <TabsList>
                            <TabsTrigger onClick={() => {setActiveTab(<CompetitionEditorEventSettings />); setWhichTab("eventSettings");}}  value="eventSettings">Settings</TabsTrigger>
                            <TabsTrigger onClick={()=> {setActiveTab(<CompetitionEditorEvents hideButtons ={() => setShowButtons(true)} backArrow={handleBackArrowClick} handleAddEvent={handleAddEvent} />); setWhichTab("events");}}  value="events">Events</TabsTrigger>
                        </TabsList>
                    )}  
                </Tabs>}
            {addEvent ? null : <>{activeTab}</>}
            {showButtons  ? null : (
            <div className='flex flex-col justify-center items-center'> 
                {whichTab === 'events' ? (
                <div className='mb-6 mt-4' onClick={() => addDay()}>
                    <Button  variant="secondary" className="text-white w-50 bg-blue-500 cursor-pointer hover:bg-blue-600">
                        Add Day
                    </Button>
                </div>
                ) : null }
                <div className="flex flex-row gap-4 mb-4">
                    <Button variant="secondary" className="text-white w-50 bg-blue-500 cursor-pointer hover:bg-blue-600" onClick={saveMeet}>
                        Save competition
                    </Button>
                    <div onClick={() => handleSubmitCompetition()}>
                        <Button  variant="secondary" className="text-white w-50 bg-blue-500 cursor-pointer hover:bg-blue-600">
                            Submit competition
                        </Button>
                    </div>
                </div>
            </div>
            )}
        </div>
            
    );
}

export default CreateAndEditCompetition;
 