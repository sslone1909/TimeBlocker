import { detailsError, type ProjectDetails } from './projectDetails';

interface ProjectDetailsFieldsProps {
  value: ProjectDetails;
  onChange: (value: ProjectDetails) => void;
  compact?: boolean;
}

// Description, owner and dates: shared by the new-project and edit-project forms
export function ProjectDetailsFields({ value, onChange, compact }: ProjectDetailsFieldsProps) {
  const set = (field: keyof ProjectDetails) => (e: { target: { value: string } }) =>
    onChange({ ...value, [field]: e.target.value });
  const error = detailsError(value);
  const input = `w-full border border-slate-300 rounded-lg px-3 ${compact ? 'py-1.5' : 'py-2'} text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500`;
  const label = 'block text-xs text-slate-500 mb-1';

  return (
    <div className="space-y-3">
      <label className="block">
        <span className={label}>Description</span>
        <textarea
          value={value.description}
          onChange={set('description')}
          rows={compact ? 2 : 3}
          placeholder="What is this project about?"
          className={`${input} resize-none`}
        />
      </label>
      <label className="block">
        <span className={label}>Owner</span>
        <input type="text" value={value.owner} onChange={set('owner')} placeholder="Who is responsible?" className={input} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className={label}>Start date</span>
          <input type="date" value={value.startDate} onChange={set('startDate')} className={input} />
        </label>
        <label className="block">
          <span className={label}>End date</span>
          <input type="date" value={value.endDate} min={value.startDate || undefined} onChange={set('endDate')} className={input} />
        </label>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
