import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import HamburgerMenu from '@/components/ui/hamburgerMenu';
import ActivityTracker from '@/components/ActivityTracker';
import { ArrowLeft } from '@/components/ui/arrows';
import { useAlertStore } from '@/stores/useAlertStore';
import { meetApi, type CompetitionResultsDay, type CompetitionResultsEvent, type CompetitionResultsResponse } from '@/services/meetApi';

const ADMIN_USER_ID = (import.meta.env.VITE_ADMIN_USER_ID as string | undefined)?.trim() ?? '';

type ResultRow = { place: string; swimmerId: string };

const AdminCompetitionResults: React.FC = () => {
  const navigate = useNavigate();
  const { competitionId } = useParams();
  const [competition, setCompetition] = React.useState<CompetitionResultsResponse | null>(null);
  const [rowsByEvent, setRowsByEvent] = React.useState<Record<string, ResultRow[]>>({});
  const [dirtyEventIds, setDirtyEventIds] = React.useState<Set<string>>(new Set());
  const [selectedDayId, setSelectedDayId] = React.useState('');
  const [selectedEventId, setSelectedEventId] = React.useState('');
  const [loadError, setLoadError] = React.useState('');
  const [saveError, setSaveError] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const setAlert = useAlertStore((state) => state.setAlert);

  React.useEffect(() => {
    let isCurrentRequest = true;

    if (!competitionId) {
      setLoadError('Competition ID is required.');
      setIsLoading(false);
      return;
    }
    if (!ADMIN_USER_ID) {
      setLoadError('Missing VITE_ADMIN_USER_ID. Set it in swim-swam-front-end/.env.local');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    void meetApi.getCompetitionResults(competitionId, ADMIN_USER_ID)
      .then((data) => {
        if (!isCurrentRequest) return;
        const pickCount = data.picksPerEvent ?? 4;
        const savedByEvent = new Map((data.results ?? []).map((saved) => [String(saved.eventId), saved.entries]));
        const initialRows = Object.fromEntries(
          data.days.flatMap((day) => day.events.map((event) => [
            event.id,
            Array.from({ length: pickCount }, (_, index): ResultRow => {
              const savedEntry = savedByEvent.get(event.id)?.[index];
              return savedEntry
                ? { place: String(savedEntry.place), swimmerId: String(savedEntry.swimmerId) }
                : { place: index === 0 ? '1' : '', swimmerId: '' };
            }),
          ])),
        );
        setCompetition(data);
        setRowsByEvent(initialRows);
        setDirtyEventIds(new Set());
        setLoadError('');
      })
      .catch((error) => {
        if (!isCurrentRequest) return;
        setLoadError(error instanceof Error ? error.message : 'Failed to load competition results');
      })
      .finally(() => {
        if (isCurrentRequest) setIsLoading(false);
      });

    return () => {
      isCurrentRequest = false;
    };
  }, [competitionId]);

  const sortedDays = React.useMemo(() => {
    return [...(competition?.days ?? [])].sort((left, right) => (left.day_order ?? 0) - (right.day_order ?? 0));
  }, [competition?.days]);

  const selectedDay: CompetitionResultsDay | undefined = sortedDays.find((day) => day.id === selectedDayId);
  const sortedEvents = React.useMemo(() => {
    return [...(selectedDay?.events ?? [])].sort((left, right) => (left.event_order ?? 0) - (right.event_order ?? 0));
  }, [selectedDay?.events]);
  const selectedEvent: CompetitionResultsEvent | undefined = sortedEvents.find((event) => event.id === selectedEventId);
  const pickCount = competition?.picksPerEvent ?? 4;

  const updateRow = (eventId: string, rowIndex: number, changes: Partial<ResultRow>) => {
    setDirtyEventIds((previous) => new Set(previous).add(eventId));
    setRowsByEvent((previous) => ({
      ...previous,
      [eventId]: (previous[eventId] ?? []).map((row, index) => {
        if (index === rowIndex) return { ...row, ...changes };
        const changedRow = { ...(previous[eventId] ?? [])[rowIndex], ...changes };
        const isRowComplete = changedRow.place !== '' && changedRow.swimmerId !== '';
        return index > rowIndex && !isRowComplete ? { place: '', swimmerId: '' } : row;
      }),
    }));
  };

  const saveResults = async () => {
    if (!competitionId || !competition || !ADMIN_USER_ID) return;

    const hasPartialRow = Object.values(rowsByEvent).some((rows) => rows.some((row, index) => (row.place === '') !== (row.swimmerId === '') && !(index === 0 && row.swimmerId === '')));
    if (hasPartialRow) {
      setSaveError('Every row needs both a place and a swimmer. Finish or clear the incomplete rows.');
      return;
    }

    if (dirtyEventIds.size === 0) {
      setSaveError('');
      return;
    }

    const results = competition.days.flatMap((day) => day.events.filter((event) => dirtyEventIds.has(event.id)).flatMap((event) => {
      const rows = rowsByEvent[event.id] ?? [];
      return event.swimmers.map((swimmer) => {
        const rowIndex = rows.findIndex((candidate) => candidate.swimmerId === swimmer.id);
        return {
          eventId: event.id,
          swimmerId: swimmer.id,
          placeFinish: rowIndex >= 0 ? Number(rows[rowIndex].place) : null,
          position: rowIndex >= 0 ? rowIndex + 1 : null,
        };
      });
    }));

    try {
      setIsSaving(true);
      setSaveError('');
      await meetApi.saveCompetitionResults(competitionId, results, ADMIN_USER_ID);
      setDirtyEventIds(new Set());
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to save competition results');
    } finally {
      setIsSaving(false);
    }
  };

  const RED = 'border-red-400/80 shadow-[0_0_14px_rgba(248,113,113,0.35)]';
  const YELLOW = 'border-yellow-300/80 shadow-[0_0_14px_rgba(250,204,21,0.35)]';
  const GREEN = 'border-green-300/80 shadow-[0_0_14px_rgba(74,222,128,0.35)]';

  const getEventStatus = (event: CompetitionResultsEvent): 'empty' | 'partial' | 'complete' => {
    const filled = (rowsByEvent[event.id] ?? []).filter((row) => row.swimmerId !== '').length;
    if (event.swimmers.length === 0) return 'complete';
    if (filled === 0) return 'empty';
    return filled < Math.min(pickCount, event.swimmers.length) || dirtyEventIds.has(event.id) ? 'partial' : 'complete';
  };

  const getEventStatusClass = (event: CompetitionResultsEvent) => {
    const status = getEventStatus(event);
    return status === 'complete' ? GREEN : status === 'partial' ? YELLOW : RED;
  };

  const getDayStatusClass = (day: CompetitionResultsDay) => {
    if (day.events.length === 0) return 'border-slate-700';
    const statuses = day.events.map(getEventStatus);
    if (statuses.every((status) => status === 'complete')) return GREEN;
    if (statuses.every((status) => status === 'empty')) return RED;
    return YELLOW;
  };

  const canComplete = !isSaving && (competition?.days ?? []).length > 0
    && (competition?.days ?? []).every((day) => day.events.every((event) => getEventStatus(event) === 'complete'));

  const completeCompetition = async () => {
    if (!competitionId || !ADMIN_USER_ID) return;
    try {
      setSaveError('');
      await meetApi.completeCompetition(competitionId, ADMIN_USER_ID);
      navigate('/adminPage');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Failed to complete competition');
    }
  };

  const confirmComplete = () => {
    setAlert?.({
      show: true,
      message: 'Are you sure you want to complete the competition? This means no more changes can be made.',
      confirmAction: () => void completeCompetition(),
    });
  };

  return (
    <div className='relative min-h-screen w-full bg-slate-950 text-white'>
      <ActivityTracker />
      <HamburgerMenu />

      <main className='mx-auto w-full max-w-5xl px-6 pb-12 pt-8'>
        <div className='mb-8 grid grid-cols-[1fr_auto_1fr] items-center gap-3'>
          <Button type='button' variant='outline' className='justify-self-start cursor-pointer border-slate-700 bg-slate-900 text-slate-300/70 transition-colors hover:bg-slate-800 hover:text-white' onClick={() => navigate('/adminPage')}>
            Back to competitions
          </Button>
          <div className='text-center'>
            <h1 className='text-3xl font-semibold'>{competition?.title ?? 'Competition results'}</h1>
            <p className='mt-1 text-sm text-slate-300'>Assign event finish places from 1 to {pickCount}.</p>
          </div>
          <div />
        </div>

        {isLoading ? <p className='text-center text-slate-300'>Loading results...</p> : null}
        {loadError ? <p className='mb-6 text-center text-red-300'>{loadError}</p> : null}

        {!isLoading && !loadError && competition ? (
          <>
            {!selectedDay ? (
              <section className='mx-auto flex w-full max-w-[19rem] flex-col items-center gap-3'>
                {sortedDays.map((day, index) => (
                  <button
                    key={day.id}
                    type='button'
                    onClick={() => setSelectedDayId(day.id)}
                    className={`w-full max-w-[19rem] cursor-pointer rounded-md border bg-slate-900 px-4 py-4 text-center transition-transform duration-150 hover:scale-105 ${getDayStatusClass(day)}`}
                  >
                    <span className='block font-semibold'>{day.title || `Day ${index + 1}`}</span>
                    <span className='mt-1 block text-sm text-slate-300'>
                      {day.events.length} {day.events.length === 1 ? 'event' : 'events'}
                    </span>
                  </button>
                ))}
              </section>
            ) : !selectedEvent ? (
              <section className='mx-auto w-full max-w-[21rem]'>
                <div className='mb-3 flex flex-col items-center gap-2'>
                  <h2 className='text-center text-2xl font-semibold'>{selectedDay.title}</h2>
                  <Button type='button' variant='ghost' title='Back to days' aria-label='Back to days' className='h-8 w-8 cursor-pointer self-start p-0 text-slate-300/70 transition-colors hover:bg-transparent hover:text-white' onClick={() => setSelectedDayId('')}>
                    <ArrowLeft />
                  </Button>
                </div>
                <div className='flex flex-col gap-3'>
                  {sortedEvents.map((event) => (
                    <button
                      key={event.id}
                      type='button'
                      onClick={() => setSelectedEventId(event.id)}
                      className={`cursor-pointer rounded-md border bg-slate-900 px-4 py-4 text-left transition-transform duration-150 hover:scale-105 ${getEventStatusClass(event)}`}
                    >
                      <span className='block font-medium'>{event.title}</span>
                      <span className='mt-1 block text-sm text-slate-300'>{event.swimmers.length} swimmers</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              <section className='mx-auto w-full max-w-2xl'>
                <div className='mb-3 flex flex-col items-stretch gap-2'>
                  <h2 className='self-center text-center text-2xl font-semibold'>{selectedEvent.title}</h2>
                  <Button type='button' variant='ghost' title='Back to events' aria-label='Back to events' className='h-8 w-8 cursor-pointer self-start p-0 text-slate-300/70 transition-colors hover:bg-transparent hover:text-white' onClick={() => setSelectedEventId('')}>
                    <ArrowLeft />
                  </Button>
                </div>
                <div className='overflow-hidden rounded-md border border-slate-700'>
                  <div className='grid grid-cols-[8rem_minmax(0,1fr)] gap-3 bg-slate-900 px-4 py-3 text-xs font-semibold uppercase text-slate-300'>
                    <span>Place</span>
                    <span>Swimmer</span>
                  </div>
                  {(rowsByEvent[selectedEvent.id] ?? []).map((row, rowIndex, rows) => {
                    const previousRow = rows[rowIndex - 1];
                    const nextRow = rows[rowIndex + 1];
                    const isRowEnabled = rowIndex === 0 || (previousRow.place !== '' && previousRow.swimmerId !== '');
                    const previousPlace = previousRow && previousRow.place !== '' ? Number(previousRow.place) : 1;
                    const nextPlace = nextRow && nextRow.place !== '' ? Number(nextRow.place) : null;
                    const lowestPlace = rowIndex === 0 ? 1 : Math.max(previousPlace, nextPlace === null ? 1 : nextPlace - 1);
                    const highestPlace = rowIndex === 0 ? 1 : Math.min(previousPlace + 1, pickCount, nextPlace ?? pickCount);
                    const takenSwimmers = new Set(rows.filter((_, index) => index !== rowIndex).map((other) => other.swimmerId).filter(Boolean));

                    return (
                      <div key={rowIndex} className={`grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-3 border-t border-slate-800 px-4 py-3 ${isRowEnabled ? '' : 'opacity-40'}`}>
                        <select
                          aria-label={`Place for row ${rowIndex + 1}`}
                          className='h-9 w-full cursor-pointer rounded-md border border-slate-700 bg-white px-2 text-black disabled:cursor-not-allowed'
                          disabled={!isRowEnabled || rowIndex === 0}
                          value={row.place}
                          onChange={(event) => updateRow(selectedEvent.id, rowIndex, { place: event.target.value })}
                        >
                          {rowIndex === 0 ? null : <option value=''>Place</option>}
                          {Array.from({ length: Math.max(0, highestPlace - lowestPlace + 1) }, (_, index) => String(lowestPlace + index)).map((place) => (
                            <option key={place} value={place}>{place}</option>
                          ))}
                        </select>
                        <select
                          aria-label={`Swimmer for row ${rowIndex + 1}`}
                          className='h-9 w-full cursor-pointer rounded-md border border-slate-700 bg-white px-2 text-black disabled:cursor-not-allowed'
                          disabled={!isRowEnabled}
                          value={row.swimmerId}
                          onChange={(event) => updateRow(selectedEvent.id, rowIndex, { swimmerId: event.target.value })}
                        >
                          <option value=''>Select swimmer</option>
                          {selectedEvent.swimmers
                            .filter((swimmer) => !takenSwimmers.has(swimmer.id))
                            .map((swimmer) => (
                              <option key={swimmer.id} value={swimmer.id}>{swimmer.name}</option>
                            ))}
                        </select>
                      </div>
                    );
                  })}
                  {selectedEvent.swimmers.length === 0 ? <p className='px-4 py-6 text-center text-slate-300'>No swimmers in this event.</p> : null}
                </div>
              </section>
            )}

            <div className='mt-8 flex flex-col items-center gap-2'>
              {saveError ? <p className='text-sm text-red-300'>{saveError}</p> : null}
              <Button type='button' className='cursor-pointer bg-blue-600 text-white hover:bg-blue-700' onClick={() => void saveResults()} disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save results'}
              </Button>
              <Button type='button' className='cursor-pointer bg-green-600 text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400' onClick={confirmComplete} disabled={!canComplete}>
                Complete
              </Button>
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
};

export default AdminCompetitionResults;