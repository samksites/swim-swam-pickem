import HamburgerMenu from '@/components/ui/hamburgerMenu';
import { useNavigate } from 'react-router-dom';
import { generalInfoApi, type EnteredCompetitionListItem, type EnteredOpenCompetitionListItem, type LiveCompetitionListItem } from '@/services/generalInfoApi';
import { authApi, SESSION_EXPIRED_EVENT, type AuthUser } from '@/services/authApi';
import ActivityTracker from '@/components/ActivityTracker';
import React from 'react';
import { formatCompetitionStart } from '@/lib/utils';

type HomeCompetition = {
  comp_id: number;
  title: string;
  status: LiveCompetitionListItem['status'];
  starts_on?: string;
  picks_status?: -1 | 1;
};

const formatEntriesCountdown = (value: string | undefined, now: number): string => {
  if (!value) return 'Entry deadline unavailable';
  const deadline = new Date(value).getTime();
  if (Number.isNaN(deadline)) return 'Entry deadline unavailable';

  const remaining = deadline - now;
  if (remaining <= 0) return 'Entries closed';

  const hours = Math.floor(remaining / (60 * 60 * 1000));
  if (remaining < 24 * 60 * 60 * 1000) {
    return `Entries close in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }
  const days = Math.floor(remaining / (24 * 60 * 60 * 1000));
  return `Entries close in ${days} ${days === 1 ? 'day' : 'days'}`;
};

const CompetitionListSection: React.FC<{
  title: string;
  emptyMessage: string;
  competitions: HomeCompetition[];
  valueLabel?: string;
  valueAccessor: (competition: HomeCompetition) => string | undefined;
  formatValue?: (value: string | undefined) => string;
  onSelect?: (competition: HomeCompetition) => void;
  showPicksStatus?: boolean;
}> = ({ title, emptyMessage, competitions, valueLabel, valueAccessor, formatValue = formatCompetitionStart, onSelect, showPicksStatus = false }) => {
  return (
    <div className='mb-12'>
      <h2 className='text-2xl font-semibold mb-4 text-center'>{title}</h2>

      {competitions.length === 0 ? (
        <p className='text-slate-300 text-center'>{emptyMessage}</p>
      ) : (
        <div className='flex flex-col gap-2'>
          {competitions.map((competition) => {
            const rowContent = (
              <>
                <div className='min-w-0 font-medium text-white'>{competition.title}</div>
                {showPicksStatus ? (
                  <div className='text-center text-sm text-slate-200'>
                    {competition.picks_status === 1 ? 'Complete' : competition.picks_status === -1 ? 'Incomplete' : 'Status unavailable'}
                  </div>
                ) : null}
                <div className={`text-sm text-slate-300 ${showPicksStatus ? 'text-right' : ''}`}>
                  {valueLabel ? `${valueLabel} ` : ''}{formatValue(valueAccessor(competition))}
                </div>
              </>
            );
            const layoutClassName = showPicksStatus ? 'grid grid-cols-3' : 'flex justify-between';
            const statusClassName = showPicksStatus && competition.picks_status === -1
              ? 'border-yellow-300/60 shadow-[0_0_10px_rgba(250,204,21,0.2)]'
              : showPicksStatus && competition.picks_status === 1
                ? 'border-green-300/60 shadow-[0_0_10px_rgba(74,222,128,0.2)]'
                : 'border-slate-700';
            const rowClassName = `w-full rounded-md border bg-slate-900 px-4 py-3 items-center gap-3 text-left transition-all duration-200 ease-out ${layoutClassName} ${statusClassName}`;

            return onSelect ? (
              <button
                key={competition.comp_id}
                type='button'
                onClick={() => onSelect(competition)}
                className={`${rowClassName} cursor-pointer hover:scale-[1.01] ${showPicksStatus ? '' : 'hover:border-slate-200/80 hover:shadow-[0_0_16px_rgba(255,255,255,0.25)]'}`}
              >
                {rowContent}
              </button>
            ) : (
              <div key={competition.comp_id} className={rowClassName}>
                {rowContent}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const [liveCompetitions, setLiveCompetitions] = React.useState<LiveCompetitionListItem[]>([]);
  const [enteredOpenCompetitions, setEnteredOpenCompetitions] = React.useState<EnteredOpenCompetitionListItem[]>([]);
  const [loadError, setLoadError] = React.useState<string>('');
  const [currentUser, setCurrentUser] = React.useState<AuthUser | null>(null);
  const [enteredCompetitions, setEnteredCompetitions] = React.useState<EnteredCompetitionListItem[]>([]);
  const [enteredCompetitionsError, setEnteredCompetitionsError] = React.useState('');
  const [isEnteredCompetitionsLoading, setIsEnteredCompetitionsLoading] = React.useState(false);
  const [now, setNow] = React.useState(() => Date.now());
  const publicUserId = currentUser?.publicUserId;

  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  React.useEffect(() => {
    let active = true;
    const handleSessionExpired = () => {
      active = false;
      setCurrentUser(null);
      setEnteredOpenCompetitions([]);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    const run = async () => {
      try {
        const user = await authApi.getCurrentUser();
        if (active) setCurrentUser(user);
      } catch {
        if (active) setCurrentUser(null);
      }
    };

    void run();
    return () => {
      active = false;
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, []);

  React.useEffect(() => {
    if (!publicUserId) {
      setEnteredCompetitions([]);
      setEnteredCompetitionsError('');
      setIsEnteredCompetitionsLoading(false);
      return;
    }

    let isCurrentRequest = true;
    setIsEnteredCompetitionsLoading(true);
    void generalInfoApi.getEnteredCompetitions(publicUserId)
      .then((competitions) => {
        if (!isCurrentRequest) return;
        setEnteredCompetitions(competitions);
        setEnteredCompetitionsError('');
      })
      .catch((error) => {
        if (!isCurrentRequest) return;
        const message = error instanceof Error ? error.message : 'Failed to load your competitions';
        setEnteredCompetitionsError(message);
        setEnteredCompetitions([]);
      })
      .finally(() => {
        if (isCurrentRequest) setIsEnteredCompetitionsLoading(false);
      });

    return () => {
      isCurrentRequest = false;
    };
  }, [publicUserId]);

  React.useEffect(() => {
    let active = true;
    let sessionExpired = false;
    const handleSessionExpired = () => { sessionExpired = true; };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    const run = async () => {
      try {
        const homeCompetitions = await generalInfoApi.getHomePageCompetitions();
        if (!active) return;
        setLiveCompetitions(homeCompetitions.competitions);
        if (!sessionExpired) setEnteredOpenCompetitions(homeCompetitions.enteredOpenCompetitions);
        setLoadError('');
      } catch (error) {
        if (!active) return;
        const message = error instanceof Error ? error.message : 'Failed to load competitions';
        setLoadError(message);
        setLiveCompetitions([]);
        setEnteredOpenCompetitions([]);
      }
    };

    void run();
    return () => {
      active = false;
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, []);

  const enteredOpenCompetitionIds = new Set(enteredOpenCompetitions.map((competition) => competition.comp_id));
  const openCompetitions = liveCompetitions.filter((competition) =>
    competition.status === 'open'
    && (!currentUser || !enteredOpenCompetitionIds.has(competition.comp_id)),
  );
  const upcomingCompetitions = liveCompetitions.filter((competition) => competition.status === 'upcoming');
  const enteredCurrentCompetitions = enteredCompetitions.filter((competition) => competition.status === 'current');
  const enteredCompetitionsEmptyMessage = isEnteredCompetitionsLoading
    ? 'Loading your competitions...'
    : enteredCompetitionsError || 'No entered competitions in this category.';

  return (
    <div className='relative min-h-screen w-full bg-slate-950 text-white'>
      <ActivityTracker onSessionExpired={() => setCurrentUser(null)} />
      <HamburgerMenu />

      <div className='w-full pt-8 text-center px-6'>
        <h1 className='text-4xl font-semibold'>Swim Swam Pickem</h1>
      </div>

      <div className='mt-16 px-6 max-w-2xl mx-auto'>
        {loadError ? <p className='text-red-300 mb-8'>{loadError}</p> : null}

        <CompetitionListSection
          title='Open competitions'
          emptyMessage='No open competitions right now.'
          competitions={openCompetitions}
          valueAccessor={(competition) => competition.starts_on}
          formatValue={(value) => formatEntriesCountdown(value, now)}
          onSelect={(competition) => navigate(`/enterCompetition/${competition.comp_id}`)}
        />

        <CompetitionListSection
          title='Up coming competitions'
          emptyMessage='No upcoming competitions right now.'
          competitions={upcomingCompetitions}
          valueLabel='Starts:'
          valueAccessor={(competition) => competition.starts_on}
        />

        {currentUser ? (
          <>
            <CompetitionListSection
              title='Your open competitions'
              emptyMessage='You have not entered any open competitions.'
              competitions={enteredOpenCompetitions}
              showPicksStatus
              valueAccessor={(competition) => competition.starts_on}
              formatValue={(value) => formatEntriesCountdown(value, now)}
              onSelect={(competition) => navigate(`/enterCompetition/${competition.comp_id}`)}
            />
            <CompetitionListSection
              title='Your current competitions'
              emptyMessage={enteredCompetitionsEmptyMessage}
              competitions={enteredCurrentCompetitions}
              valueLabel='Started:'
              valueAccessor={(competition) => competition.starts_on}
              onSelect={(competition) => navigate(`/competitions/${competition.comp_id}`)}
            />
          </>
        ) : null}
      </div>
    </div>
  );
};

export default HomePage;
