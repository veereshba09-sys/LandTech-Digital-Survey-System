type BadgeTone = 'green' | 'amber' | 'blue' | 'red' | 'neutral';

interface LandTechBadgeProps {
  label: string;
  tone?: BadgeTone;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  green:
    'bg-[#E9F3EC] text-[#174C38] border-[#CFE3D5] dark:bg-[#163326] dark:text-[#9FD8B4] dark:border-[#244D3A]',
  amber:
    'bg-[#FDF6E4] text-[#8A5A00] border-[#F2E0B6] dark:bg-[#332712] dark:text-[#F4CB73] dark:border-[#4D3B1A]',
  blue:
    'bg-[#EDF3FA] text-[#1E4E79] border-[#D0E1F2] dark:bg-[#14273B] dark:text-[#93C5FD] dark:border-[#213E5C]',
  red:
    'bg-[#FDECEC] text-[#B42318] border-[#F7C9C6] dark:bg-[#381818] dark:text-[#FCA5A5] dark:border-[#592424]',
  neutral:
    'bg-[#F2F4F2] text-[#4C5750] border-[#DCE2DD] dark:bg-[#1E2722] dark:text-[#B4C0B8] dark:border-[#2D3A33]',
};

export function inferStatusTone(status: string): BadgeTone {
  const s = status.toLowerCase().replace(/\s+/g, '_');
  if (['verified', 'approved', 'completed', 'registered'].includes(s)) {
    return 'green';
  }
  if (
    [
      'survey_completed',
      'scheduled',
      'survey_scheduled',
      'survey_in_progress',
    ].includes(s)
  ) {
    return 'blue';
  }
  if (['rejected', 'needs_review'].includes(s)) {
    return 'red';
  }
  if (
    ['pending', 'pending_verification', 'submitted', 'under_review'].includes(s)
  ) {
    return 'amber';
  }
  return 'neutral';
}

export function formatStatusLabel(status: string): string {
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function LandTechBadge({
  label,
  tone,
  className = '',
}: LandTechBadgeProps) {
  const resolvedTone = tone ?? inferStatusTone(label);
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium leading-5 ${TONE_CLASSES[resolvedTone]} ${className}`}
    >
      {formatStatusLabel(label)}
    </span>
  );
}
