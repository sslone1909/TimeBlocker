// Side-by-side layout for tasks whose times overlap, like Google Calendar: each
// group of overlapping tasks is split into columns, and every task in the group
// gets the same width so none hides another.
export interface Placement {
  col: number;  // which column, from 0
  cols: number; // how many columns its group has
}

export function layoutOverlaps<T extends { id: string; startSlot: number; durationSlots: number }>(
  tasks: T[],
): Map<string, Placement> {
  const placements = new Map<string, Placement>();
  const sorted = [...tasks].sort(
    (a, b) => a.startSlot - b.startSlot || b.durationSlots - a.durationSlots,
  );

  let group: { id: string; col: number }[] = [];
  let columnEnds: number[] = []; // where the last task in each column ends
  let groupEnd = -1;

  const closeGroup = () => {
    for (const { id, col } of group) placements.set(id, { col, cols: columnEnds.length });
    group = [];
    columnEnds = [];
  };

  for (const task of sorted) {
    const start = task.startSlot;
    const end = task.startSlot + Math.max(task.durationSlots, 1);
    if (start >= groupEnd) closeGroup();
    let col = columnEnds.findIndex((colEnd) => colEnd <= start);
    if (col === -1) {
      col = columnEnds.length;
      columnEnds.push(end);
    } else {
      columnEnds[col] = end;
    }
    group.push({ id: task.id, col });
    groupEnd = Math.max(groupEnd, end);
  }
  closeGroup();
  return placements;
}

// left/width for an absolutely positioned block inside a column of the calendar.
// inset: space kept at each side of the day column; gap: space between blocks.
export function placementStyle(p: Placement | undefined, inset: number, gap: number) {
  const { col, cols } = p ?? { col: 0, cols: 1 };
  return {
    left: `calc(${inset}px + (100% - ${inset * 2}px) * ${col} / ${cols})`,
    width: `calc((100% - ${inset * 2}px) / ${cols} - ${cols > 1 ? gap : 0}px)`,
  };
}
