import React from 'react';
import { useNavigate } from 'react-router-dom';
import ActivityTracker from '@/components/ActivityTracker';
import HamburgerMenu from '@/components/ui/hamburgerMenu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authApi, type AuthUser, type UserPageData } from '@/services/authApi';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Pencil, X } from 'lucide-react';

const formatJoinedDate = (value: string): string => new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
}).format(new Date(value));

const UserPage: React.FC = () => {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = React.useState<AuthUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');
  const [pageData, setPageData] = React.useState<UserPageData | null>(null);
  const [pageDataError, setPageDataError] = React.useState('');
  const [isPageDataLoading, setIsPageDataLoading] = React.useState(false);
  const [usernameInput, setUsernameInput] = React.useState('');
  const [usernameError, setUsernameError] = React.useState('');
  const [usernameSuccess, setUsernameSuccess] = React.useState('');
  const [isSavingUsername, setIsSavingUsername] = React.useState(false);
  const [isEditingUsername, setIsEditingUsername] = React.useState(false);
  const publicUserId = currentUser?.publicUserId;

  React.useEffect(() => {
    const run = async () => {
      try {
        const user = await authApi.getCurrentUser();
        if (!user) {
          navigate('/');
          return;
        }

        setCurrentUser(user);
        setUsernameInput(user.username);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to load user settings';
        setLoadError(message);
      } finally {
        setIsAuthLoading(false);
      }
    };

    void run();
  }, [navigate]);

  React.useEffect(() => {
    if (!publicUserId) return;
    let active = true;
    setIsPageDataLoading(true);
    setPageDataError('');
    void authApi.getUserPage()
      .then((data) => {
        if (active) setPageData(data);
      })
      .catch((error: unknown) => {
        if (active) setPageDataError(error instanceof Error ? error.message : 'Failed to load your page');
      })
      .finally(() => {
        if (active) setIsPageDataLoading(false);
      });
    return () => { active = false; };
  }, [publicUserId]);

  const handleUpdateUsername = async () => {
    const trimmed = usernameInput.trim();
    if (!trimmed || trimmed === currentUser?.username) return;

    setUsernameError('');
    setUsernameSuccess('');
    setIsSavingUsername(true);
    try {
      const updatedUser = await authApi.updateUsername(trimmed);
      setCurrentUser(updatedUser);
      setUsernameInput(updatedUser.username);
      setUsernameSuccess('Username updated successfully.');
      setIsEditingUsername(false);
    } catch (error) {
      setUsernameError(error instanceof Error ? error.message : 'Failed to update username');
    } finally {
      setIsSavingUsername(false);
    }
  };

  return (
    <div className='relative min-h-screen w-full bg-slate-950 text-white'>
      <ActivityTracker onSessionExpired={() => setCurrentUser(null)} />
      <HamburgerMenu />

      <div className='w-full pt-8 text-center px-6'>
        <h1 className='text-4xl font-semibold'>User information</h1>
      </div>

      <div className='mt-12 px-6 max-w-2xl mx-auto'>
        {isAuthLoading ? <p className='text-slate-300 text-center'>Loading...</p> : null}
        {loadError ? <p className='text-red-300 text-center mb-6'>{loadError}</p> : null}

        {!isAuthLoading && !currentUser ? (
          <p className='text-slate-300 text-center'>You must be signed in to view your page.</p>
        ) : null}

        {currentUser ? (
          <Tabs defaultValue='competitions' className='w-full'>
            <TabsList className='h-auto w-full flex-wrap gap-1 border border-slate-700 bg-slate-900'>
              <TabsTrigger className='text-white data-[state=active]:bg-white data-[state=active]:text-black' value='competitions'>My competitions</TabsTrigger>
              <TabsTrigger className='text-white data-[state=active]:bg-white data-[state=active]:text-black' value='stats'>Lifetime Stats</TabsTrigger>
              <TabsTrigger className='text-white data-[state=active]:bg-white data-[state=active]:text-black' value='settings'>User settings</TabsTrigger>
            </TabsList>
            <TabsContent value='competitions'>
              {isPageDataLoading ? <p className='text-center text-slate-300'>Loading competitions...</p> : null}
              {pageDataError ? <p className='text-center text-red-300'>{pageDataError}</p> : null}
              {pageData && pageData.competitions.length === 0 ? <p className='text-center text-slate-300'>You have not entered any competitions.</p> : null}
              <div className='flex flex-col gap-2'>
                {pageData?.competitions.map((competition) => (
                  competition.status === 'current' || competition.status === 'completed' ? (
                    <button key={competition.user_competition_id} type='button' className='w-full cursor-pointer rounded-md border border-slate-700 bg-slate-900 px-4 py-3 text-left hover:border-slate-300' onClick={() => navigate(`/competitions/${competition.comp_id}`)}>
                      <div className='font-medium'>{competition.title}</div>
                      <div className='mt-1 text-sm text-slate-300'>{competition.status === 'current' ? 'Live' : 'Completed'} · {competition.total_score ?? 0} points</div>
                    </button>
                  ) : (
                    <div key={competition.user_competition_id} className='rounded-md border border-slate-700 bg-slate-900 px-4 py-3'>
                      <div className='font-medium'>{competition.title}</div>
                      <div className='mt-1 text-sm text-slate-300'>{competition.status.charAt(0).toUpperCase() + competition.status.slice(1)} · {competition.total_score ?? 0} points</div>
                    </div>
                  )
                ))}
              </div>
            </TabsContent>
            <TabsContent value='stats'>
              {isPageDataLoading ? <p className='text-center text-slate-300'>Loading statistics...</p> : null}
              {pageDataError ? <p className='text-center text-red-300'>{pageDataError}</p> : null}
              {pageData ? (
                <div className='overflow-hidden rounded-md border border-slate-700 bg-slate-900'>
                  <table className='w-full text-left'>
                    <tbody>
                      <tr className='border-b border-slate-700'><th scope='row' className='px-4 py-4 font-medium text-slate-300'>Joined</th><td className='px-4 py-4'>{formatJoinedDate(pageData.stats.created_on)}</td></tr>
                      <tr className='border-b border-slate-700'><th scope='row' className='px-4 py-4 font-medium text-slate-300'>Competitions entered</th><td className='px-4 py-4'>{pageData.stats.competitions_entered}</td></tr>
                      <tr className='border-b border-slate-700'><th scope='row' className='px-4 py-4 font-medium text-slate-300'>Total points scored</th><td className='px-4 py-4'>{pageData.stats.total_points_scored}</td></tr>
                      <tr><th scope='row' className='px-4 py-4 font-medium text-slate-300'>Highest rank</th><td className='px-4 py-4'>{pageData.stats.highest_rank ?? 'No completed competitions'}</td></tr>
                    </tbody>
                  </table>
                </div>
              ) : null}
            </TabsContent>
            <TabsContent value='settings'>
            <div className='overflow-hidden rounded-md border border-slate-700 bg-slate-900'>
              <table className='w-full text-left'>
                <tbody>
                  <tr className='border-b border-slate-700'>
                    <th scope='row' className='w-1/3 px-4 py-4 font-medium text-slate-300'>Username</th>
                    <td className='px-4 py-4'>
                      {isEditingUsername ? (
                        <div className='flex flex-wrap items-center gap-2'>
                          <Input
                            className='max-w-xs text-white'
                            value={usernameInput}
                            onChange={(event) => setUsernameInput(event.target.value)}
                            autoFocus
                          />
                          <Button
                            type='button'
                            className='cursor-pointer'
                            disabled={isSavingUsername || !usernameInput.trim() || usernameInput.trim() === currentUser.username}
                            onClick={() => void handleUpdateUsername()}
                          >
                            {isSavingUsername ? 'Saving...' : 'Save'}
                          </Button>
                          <Button type='button' variant='ghost' className='cursor-pointer text-slate-300' onClick={() => {
                            setUsernameInput(currentUser.username);
                            setUsernameError('');
                            setIsEditingUsername(false);
                          }}>
                            <X aria-hidden='true' />
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className='flex items-center justify-between gap-3'>
                          <span>{currentUser.username}</span>
                          <Button
                            type='button'
                            variant='ghost'
                            size='icon'
                            className='cursor-pointer text-slate-300'
                            aria-label='Edit username'
                            title='Edit username'
                            onClick={() => setIsEditingUsername(true)}
                          >
                            <Pencil aria-hidden='true' />
                          </Button>
                        </div>
                      )}
                      {usernameError ? <p className='mt-2 text-sm text-red-300'>{usernameError}</p> : null}
                      {usernameSuccess ? <p className='mt-2 text-sm text-green-300'>{usernameSuccess}</p> : null}
                    </td>
                  </tr>
                  <tr className='border-b border-slate-700'>
                    <th scope='row' className='px-4 py-4 font-medium text-slate-300'>Email</th>
                    <td className='px-4 py-4'>{currentUser.email}</td>
                  </tr>
                  <tr>
                    <th scope='row' className='px-4 py-4 font-medium text-slate-300'>Joined</th>
                    <td className='px-4 py-4'>{formatJoinedDate(currentUser.createdOn)}</td>
                  </tr>
                  <tr className='border-t border-slate-700'>
                    <th scope='row' className='px-4 py-4 font-medium text-slate-300'>Total points</th>
                    <td className='px-4 py-4'>{pageData?.stats.total_points_scored ?? '-'}</td>
                  </tr>
                  <tr className='border-t border-slate-700'>
                    <th scope='row' className='px-4 py-4 font-medium text-slate-300'>Ranking</th>
                    <td className='px-4 py-4'>{pageData?.stats.highest_rank ?? '-'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            </TabsContent>
          </Tabs>
        ) : null}
      </div>
    </div>
  );
};

export default UserPage;
