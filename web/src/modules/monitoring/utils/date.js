export function getWeekStarts(monthIndex, year) {
  const first = new Date(year, monthIndex, 1);
  const last = new Date(year, monthIndex + 1, 0);
  const starts = [];

  const anchor = new Date(first);
  anchor.setDate(anchor.getDate() - anchor.getDay());

  for (let d = new Date(anchor); d <= last; d.setDate(d.getDate() + 7)) {
    starts.push(new Date(d));
  }

  return starts;
}

export function getCurrentWeekIndex(weekStarts) {
  const today = new Date();
  return weekStarts.findIndex((start) => {
    const rangeStart = new Date(start);
    const monday = new Date(rangeStart);
    const offset = monday.getDay();
    monday.setDate(monday.getDate() - offset);

    const monthStart = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
    const monthEndExclusive = new Date(rangeStart.getFullYear(), rangeStart.getMonth() + 1, 1);

    const effectiveStart = rangeStart < monthStart ? monthStart : rangeStart;
    const weekEndExclusive = new Date(monday);
    weekEndExclusive.setDate(monday.getDate() + 7);
    const effectiveEnd =
      weekEndExclusive > monthEndExclusive ? monthEndExclusive : weekEndExclusive;

    return today >= effectiveStart && today < effectiveEnd;
  });
}
