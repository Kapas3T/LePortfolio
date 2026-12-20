import { cacheLife } from "next/cache";

/*
  What the pages say that moves with the calendar: the copyright year and the year of study.
  Worked out once a day, so the static pages are at most a day late.
*/

// A school year ends on 10 August. The first one ends on 10 August 2027.
const FIRST_YEAR_ENDS = 2027;
const ORDINALS = ["First", "Second", "Third", "Fourth", "Fifth"];

export async function getCalendar() {
  "use cache";
  cacheLife("days");

  const now = new Date();
  let years = 1;
  // 11 August starts the next year.
  while (now.getTime() >= Date.UTC(FIRST_YEAR_ENDS + years - 1, 7, 11)) years++;

  return {
    year: now.getUTCFullYear(),
    studyYear: ORDINALS[Math.min(years, ORDINALS.length) - 1],
  };
}
