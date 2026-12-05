import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastNotice } from '../types';

interface ToastNotificationsProps {
  toasts: ToastNotice[];
  onDismiss: (id: string) => void;
}

export function ToastNotifications({
  toasts,
  onDismiss,
}: ToastNotificationsProps) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-5 bottom-5 z-[1100] flex w-full max-w-sm flex-col gap-2.5"
    >
      <AnimatePresence mode="popLayout">
        {toasts.map((toast) => {
          const Icon =
            toast.variant === 'success'
              ? CheckCircle2
              : toast.variant === 'error'
                ? AlertCircle
                : Info;
          const iconColor =
            toast.variant === 'success'
              ? 'text-[#174C38] dark:text-[#9FD8B4]'
              : toast.variant === 'error'
                ? 'text-[#B42318] dark:text-[#FCA5A5]'
                : 'text-[#1E4E79] dark:text-[#93C5FD]';

          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="pointer-events-auto flex items-start gap-3 rounded-xl border border-[#E5EAE5] bg-white p-3.5 shadow-[0_12px_30px_-8px_rgba(32,41,35,0.16)] dark:border-[#26342C] dark:bg-[#17211C]"
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#202923] dark:text-[#ECF2EE]">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-[#77827B] dark:text-[#9AA8A0]">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-1 text-[#77827B] transition-colors hover:bg-[#F7F9F6] hover:text-[#202923] dark:hover:bg-[#1F2C25] dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
