import React from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import ActivityTracker from '@/components/ActivityTracker';
import HamburgerMenu from '@/components/ui/hamburgerMenu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { generalInfoApi, type CompetitionOverview, type CompetitionPick, type PublicEntryPicks } from '@/services/generalInfoApi';
import { AlertTriangle, Check, X } from 'lucide-react';

const PickScoreIndicator: React.FC<{ points: number | null | undefined }> = ({ points }) => {
  if (points == null) return null;
  const label = `${points} ${points === 1 ? 'point' : 'points'}`;
  if (points === 3) return <span aria-label={label} title={label} className='ml-2 inline-flex align-middle text-green-400'><Check aria-hidden='true' size={18} /></span>;
  if (points === 1) return <span aria-label={label} title={label} className='ml-2 inline-flex align-middle text-yellow-400'><AlertTriangle aria-hidden='true' size={18} /></span>;
  if (points === 0) return <span aria-label={label} title={label} className='ml-2 inline-flex align-middle text-red-400'><X aria-hidden='true' size={18} /></span>;
  return <span className='ml-2 text-slate-300'>{label}</span>;
};

const PicksList: React.FC<{ picks: CompetitionPick[]; picksPerEvent: number }> = ({ picks, picksPerEvent }) => (
  <>
    {picks.length === 0 ? <p className='text-slate-300'>There are no events in this competition.</p> : null}
    <div className='flex flex-col gap-2'>
      {picks.map((pick) => (
        <section key={pick.event_id} className='rounded-md border border-slate-700 bg-slate-900 p-4'>
          <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
            <h2 className='font-semibold'>{pick.day_title} — {pick.event_title}</h2>
            <p className='text-sm text-slate-300'>
              Event points: {pick.pick_points.reduce<number>((total, points) => total + (points ?? 0), 0)}
            </p>
          </div>
          <ol className='mt-2 list-inside list-decimal text-slate-300'>
            {[pick.first_pick, pick.second_pick, pick.third_pick, pick.fourth_pick].slice(0, picksPerEvent).map((swimmer, index) => (
              <li key={index}>{swimmer ?? 'No pick'}<PickScoreIndicator points={pick.pick_points[index]} /></li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  </>
);

const CompetitionPage: React.FC = () => {
  const { competitionId, entryId } = useParams();
  const [searchParams] = useSearchParams();
  const [data, setData] = React.useState<CompetitionOverview | null>(null);
  const [entryPicks, setEntryPicks] = React.useState<PublicEntryPicks | null>(null);
  const [error, setError] = React.useState('');
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let active = true;
    setData(null);
    setEntryPicks(null);
    setError('');
    setLoading(true);
    if (!competitionId) {
      setError('Competition ID is required.');
      setLoading(false);
      return;
    }
    void Promise.all([
      generalInfoApi.getCompetitionOverview(competitionId),
      entryId ? generalInfoApi.getPublicEntryPicks(competitionId, entryId) : Promise.resolve(null),
    ])
      .then(([result, entry]) => { if (active) { setData(result); setEntryPicks(entry); } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Failed to load competition'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [competitionId, entryId]);

  return (
    <div className='relative min-h-screen w-full bg-slate-950 text-white'>
      <ActivityTracker />
      <HamburgerMenu />
      <main className='mx-auto max-w-3xl px-6 pb-12 pt-8'>
        <h1 className='text-center text-4xl font-semibold'>{entryId ? (entryPicks ? `${entryPicks.username} picks` : 'Picks') : (data?.competition.title ?? 'Competition')}</h1>
        {loading ? <p className='mt-8 text-center text-slate-300'>Loading competition...</p> : null}
        {error ? <p className='mt-8 text-center text-red-300'>{error}</p> : null}
        {entryId ? (
          <div className='mt-8'>
            <Link to={`/competitions/${competitionId}?tab=rankings`} className='mb-4 inline-block text-sm text-sky-300 underline hover:text-sky-200'>Back to ranked results</Link>
            {data && entryPicks ? <PicksList picks={entryPicks.picks} picksPerEvent={data.competition.picks_per_event} /> : null}
          </div>
        ) : data ? (
          <Tabs defaultValue={searchParams.get('tab') === 'rankings' ? 'rankings' : 'overview'} className='mt-8 w-full'>
            <TabsList className='h-auto w-full flex-wrap gap-1 border border-slate-700 bg-slate-900'>
              <TabsTrigger className='text-white data-[state=active]:bg-white data-[state=active]:text-black' value='overview'>Overview</TabsTrigger>
              {data.signedIn ? <TabsTrigger className='text-white data-[state=active]:bg-white data-[state=active]:text-black' value='picks'>My picks</TabsTrigger> : null}
              <TabsTrigger className='text-white data-[state=active]:bg-white data-[state=active]:text-black' value='rankings'>Ranked results</TabsTrigger>
            </TabsList>
            <TabsContent value='overview'>
              <dl className='rounded-md border border-slate-700 bg-slate-900 p-4'>
                <div className='flex justify-between gap-4 py-2'><dt>Status</dt><dd>{data.competition.status === 'current' ? 'Live' : 'Completed'}</dd></div>
                <div className='flex justify-between gap-4 py-2'><dt>Submitted entries</dt><dd>{data.competition.submitted_entries}</dd></div>
                {data.signedIn ? (
                  <>
                    <div className='flex justify-between gap-4 py-2'><dt>My points</dt><dd>{data.myEntry?.total_score ?? 'Not entered'}</dd></div>
                    <div className='flex justify-between gap-4 py-2'><dt>My rank</dt><dd>{data.myEntry?.rank ?? 'Not entered'}</dd></div>
                  </>
                ) : null}
              </dl>
            </TabsContent>
            {data.signedIn ? (
              <TabsContent value='picks'>
                {!data.myEntry ? <p className='text-slate-300'>You have not entered this competition.</p> : null}
                {data.myEntry ? <PicksList picks={data.picks} picksPerEvent={data.competition.picks_per_event} /> : null}
              </TabsContent>
            ) : null}
            <TabsContent value='rankings'>
              {data.leaderboard.length === 0 ? <p className='text-slate-300'>No entries yet.</p> : (
                <div className='overflow-hidden rounded-md border border-slate-700 bg-slate-900'>
                  <table className='w-full text-left'>
                    <thead><tr className='border-b border-slate-700'><th className='px-4 py-3'>Rank</th><th className='px-4 py-3'>Username</th><th className='px-4 py-3 text-right'>Points</th></tr></thead>
                    <tbody>{data.leaderboard.map((entry) => (
                      <tr key={entry.user_competition_id} className='relative border-b border-slate-700 hover:bg-slate-800 focus-within:bg-slate-800 last:border-0'>
                        <td className='px-4 py-3'>
                          {entry.rank}
                          <Link to={`/competitions/${competitionId}/entries/${entry.user_competition_id}`} aria-label={`View ${entry.username} picks`} className='absolute inset-0 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400' />
                        </td>
                        <td className='px-4 py-3'>{entry.username}</td>
                        <td className='px-4 py-3 text-right'>{entry.total_score}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </TabsContent>
          </Tabs>
        ) : null}
      </main>
    </div>
  );
};

export default CompetitionPage;
