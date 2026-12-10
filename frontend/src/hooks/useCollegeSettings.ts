import { useEffect, useState } from 'react';

export interface HourTime { start: string; deadline: string; cutoff: string }
export interface CollegeSettings {
  percentages: { minimum: number; medical: number; condonation: number };
  timings: { junior: HourTime[]; senior: HourTime[] };
}

// The attendance minimums as set by the super admin; the defaults show until they arrive
export function useAttendanceMinimums() {
  const [percentages, setPercentages] = useState<CollegeSettings['percentages']>({ minimum: 80, medical: 75, condonation: 65 });

  useEffect(() => {
    fetch('/api/v1/college-settings')
      .then((response) => response.json())
      .then((result) => result.success && setPercentages(result.data.percentages))
      .catch(() => { /* the defaults stay on screen */ });
  }, []);

  return percentages;
}
