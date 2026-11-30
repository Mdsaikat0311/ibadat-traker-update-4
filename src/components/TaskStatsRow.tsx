import React from 'react';
import { TaskStats } from '../types/ibadat';

interface TaskStatsRowProps {
  stats: TaskStats;
}

export const TaskStatsRow: React.FC<TaskStatsRowProps> = ({ stats }) => {
  const weekPct = stats.totalWeekDays > 0 ? stats.week / stats.totalWeekDays : 0;
  const weekClass = weekPct >= 0.5 ? 'text-green-600' : 'text-red-500';

  const monthPct = stats.totalMonthDays > 0 ? stats.month / stats.totalMonthDays : 0;
  const monthClass = monthPct >= 0.5 ? 'text-green-600' : 'text-red-500';

  const lifePct = stats.totalLifetimeDays > 0 ? stats.lifetime / stats.totalLifetimeDays : 0;
  const lifeClass = lifePct >= 0.5 ? 'text-green-600' : 'text-red-500';

  const weekRank = stats.week === 0 ? 0 : (stats.weekRank ?? 1);
  const monthRank = stats.month === 0 ? 0 : (stats.monthRank ?? 1);
  const lifetimeRank = stats.lifetime === 0 ? 0 : (stats.lifetimeRank ?? 1);

  const renderBadge = (rank: number, label: string) => {
    if (rank === 0) {
      return (
        <span
          className="inline-flex items-center ml-0.5 px-1 py-0.5 rounded-full text-[8.5px] sm:text-[9.5px] font-medium border leading-none shrink-0 bg-gray-50/80 text-gray-400 border-gray-200/70 opacity-80"
          title={`${label}: #0 (কোনো পালন নেই)`}
        >
          #0
        </span>
      );
    }

    let icon = '';
    let badgeStyle = 'bg-gray-50/80 text-gray-400 border-gray-200/70 font-semibold opacity-80';

    if (rank === 1) {
      icon = '👑';
      badgeStyle = 'bg-amber-100 text-amber-800 border-amber-300 font-extrabold shadow-2xs';
    } else if (rank === 2) {
      icon = '🥈';
      badgeStyle = 'bg-slate-50/80 text-slate-500 border-slate-200/70 font-semibold opacity-85';
    } else if (rank === 3) {
      icon = '🥉';
      badgeStyle = 'bg-orange-50/80 text-orange-600/90 border-orange-200/70 font-semibold opacity-85';
    }

    return (
      <span
        className={`inline-flex items-center ml-0.5 px-1 py-0.5 rounded-full text-[8.5px] sm:text-[9.5px] border leading-none shrink-0 ${badgeStyle}`}
        title={`${label}: #${rank}`}
      >
        {icon}#{rank}
      </span>
    );
  };

  return (
    <div className="flex items-center flex-nowrap whitespace-nowrap gap-x-1 sm:gap-x-1.5 pt-1 text-[10px] sm:text-[11px] font-bold tracking-tight overflow-hidden">
      <span className={`inline-flex items-center flex-shrink-0 whitespace-nowrap ${weekClass}`}>
        <span>Week({stats.week}/{stats.totalWeekDays})</span>
        {renderBadge(weekRank, 'সাপ্তাহিক র‍্যাংক')}
      </span>

      <span className={`inline-flex items-center flex-shrink-0 whitespace-nowrap ${monthClass}`}>
        <span>Month({stats.month}/{stats.totalMonthDays})</span>
        {renderBadge(monthRank, 'মাসিক র‍্যাংক')}
      </span>

      <span className={`inline-flex items-center flex-shrink-0 whitespace-nowrap ${lifeClass}`}>
        <span>Lifetime({stats.lifetime}/{stats.totalLifetimeDays})</span>
        {renderBadge(lifetimeRank, 'লাইফটাইম র‍্যাংক')}
      </span>
    </div>
  );
};
