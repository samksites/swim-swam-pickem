import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge";
import type {  LoadedData, MeetData } from "@/types/meet";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export const validateCompetitionDates = (startDate: string): { valid: boolean; message: string } => {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(startDate);
  if (match) {
    const [, year, month, day, hour, minute] = match;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)));
    if (date.getUTCFullYear() === Number(year) && date.getUTCMonth() === Number(month) - 1 &&
        date.getUTCDate() === Number(day) && date.getUTCHours() === Number(hour) &&
        date.getUTCMinutes() === Number(minute)) return { valid: true, message: '' };
  }
  return { valid: false, message: 'Enter a valid competition start date and time in Eastern Time.' };
};

export const formatCompetitionStart = (value?: string): string => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date) + ' ET';
};

const checkCompetitionForSubmit = (swimMeet: MeetData) => {
  let errorMessage = 'Good';

  if (swimMeet.title.trim() === "") {
    errorMessage = 'Title is required.';
    return { valid: false, message: errorMessage };
  }

  if (swimMeet.type.trim() === "") {
    errorMessage = 'Type is required.';
    return { valid: false, message: errorMessage };
  }

  if (swimMeet.gender.trim() === "") {
    errorMessage = 'Gender is required.';
    return { valid: false, message: errorMessage };
  }

  if (swimMeet.startDate.trim() === "") {
    errorMessage = 'Start date is required.';
    return { valid: false, message: errorMessage };
  }

  const dateValidation = validateCompetitionDates(swimMeet.startDate);
  if (!dateValidation.valid) {
    return { valid: false, message: dateValidation.message };
  }

  if (swimMeet.days.length === 0) {
    errorMessage = 'Competition must have at least one day.';
    return { valid: false, message: errorMessage };
  }

  const dayTitles = new Set<string>();
  for (let i = 0; i < swimMeet.days.length; i++) {
    if (swimMeet.days[i].title.trim() === "") {
      errorMessage = `Day ${i + 1} title is required.`;
      return { valid: false, message: errorMessage };
    }

    const normalizedDayTitle = swimMeet.days[i].title.trim().toLowerCase();
    if (dayTitles.has(normalizedDayTitle)) {
      return { valid: false, message: `Day title "${swimMeet.days[i].title.trim()}" is duplicated. Each day must have a unique title.` };
    }
    dayTitles.add(normalizedDayTitle);

    if (swimMeet.days[i].events.length === 0) {
      errorMessage = `Day ${i + 1} has no events.`;
      return { valid: false, message: errorMessage };
    }

    for (let j = 0; j < swimMeet.days[i].events.length; j++) {
      if (swimMeet.days[i].events[j].swimmers.length === 0) {
        errorMessage = `Event "${swimMeet.days[i].events[j].title}" on Day ${i + 1} has no swimmers.`;
        return { valid: false, message: errorMessage };
      }
    }
  }

  return { valid: true, message: errorMessage };
};


export const convertMeetData = (meet: LoadedData) => {
  // Implement the conversion logic here
  const mappedValues: Map<string, boolean> = new Map(Object.entries(meet.allEvents));
  const meetData: MeetData = {
    id: meet.id !== '-1' ? meet.id : "-1",
    daysTitle: meet.daysTitle,
    days: meet.days,
    startDate: meet.startDate,
    picksPerEvent: meet.picksPerEvent ?? 4,
    title: meet.title,
    status: meet.status,
    gender: meet.gender,
    type: meet.type,
    seedTimes: meet.seedTimes,
    allEvents: mappedValues
  };
  return meetData;

}


export default checkCompetitionForSubmit;
