export interface ProjectDetails {
  description: string;
  owner: string;
  startDate: string; // 'YYYY-MM-DD' or ''
  endDate: string; // 'YYYY-MM-DD' or ''
}

export const emptyProjectDetails: ProjectDetails = { description: '', owner: '', startDate: '', endDate: '' };

// A message when the details can't be saved, otherwise null
export function detailsError(d: ProjectDetails): string | null {
  if (d.startDate && d.endDate && d.endDate < d.startDate) return 'The end date is before the start date.';
  return null;
}
