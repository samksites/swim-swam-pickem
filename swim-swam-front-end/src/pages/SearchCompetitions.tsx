import React from 'react';
import { Link } from 'react-router-dom';
import ActivityTracker from '@/components/ActivityTracker';
import { Button } from '@/components/ui/button';
import HamburgerMenu from '@/components/ui/hamburgerMenu';
import { Input } from '@/components/ui/input';
import { generalInfoApi, type LiveCompetitionListItem } from '@/services/generalInfoApi';
import { formatCompetitionStart } from '@/lib/utils';

const SearchCompetitions: React.FC = () => {
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(0);
  const [competitions, setCompetitions] = React.useState<LiveCompetitionListItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError('');
      void generalInfoApi.searchCompetitions(search, page)
        .then((result) => {
          if (!active) return;
          setCompetitions(result.items);
          setTotalPages(result.totalPages);
        })
        .catch((reason: unknown) => {
          if (!active) return;
          setCompetitions([]);
          setTotalPages(0);
          setError(reason instanceof Error ? reason.message : 'Failed to search competitions');
        })
        .finally(() => { if (active) setLoading(false); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search, page]);

  return (
    <div className='relative min-h-screen w-full bg-slate-950 text-white'>
      <ActivityTracker />
      <HamburgerMenu />
      <main className='mx-auto max-w-2xl px-6 pb-12 pt-8'>
        <h1 className='text-center text-4xl font-semibold'>Search competitions</h1>
        <Input
          aria-label='Search competitions'
          className='mt-12 border-slate-700 bg-slate-900 text-white placeholder:text-slate-400'
          placeholder='Search for competitions'
          value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(1); setLoading(true); }}
        />
        {loading ? <p className='mt-6 text-center text-slate-300'>Loading competitions...</p> : null}
        {error ? <p role='alert' className='mt-6 text-center text-red-300'>{error}</p> : null}
        {!loading && !error && competitions.length === 0 ? <p className='mt-6 text-center text-slate-300'>No competitions found.</p> : null}
        {!loading && !error ? (
          <div className='mt-6 flex flex-col gap-2'>
            {competitions.map((competition) => {
              const content = (
                <>
                  <div className='font-medium'>{competition.title}</div>
                  <div className='mt-1 text-sm text-slate-300'>
                    {competition.status === 'current' ? 'Live' : competition.status.charAt(0).toUpperCase() + competition.status.slice(1)}
                    {' · Starts: '}{formatCompetitionStart(competition.starts_on)}
                  </div>
                </>
              );
              const className = 'rounded-md border border-slate-700 bg-slate-900 px-4 py-3';
              if (competition.status === 'upcoming') return <div key={competition.comp_id} className={className}>{content}</div>;
              const to = competition.status === 'open'
                ? `/enterCompetition/${competition.comp_id}`
                : `/competitions/${competition.comp_id}`;
              return <Link key={competition.comp_id} to={to} className={`${className} hover:border-slate-300`}>{content}</Link>;
            })}
          </div>
        ) : null}
        {totalPages > 1 ? (
          <div className='mt-6 flex items-center justify-center gap-4'>
            <Button type='button' variant='outline' disabled={loading || page <= 1} onClick={() => { setLoading(true); setPage(page - 1); }}>Previous</Button>
            <span>Page {page} of {totalPages}</span>
            <Button type='button' variant='outline' disabled={loading || page >= totalPages} onClick={() => { setLoading(true); setPage(page + 1); }}>Next</Button>
          </div>
        ) : null}
      </main>
    </div>
  );
};

export default SearchCompetitions;
