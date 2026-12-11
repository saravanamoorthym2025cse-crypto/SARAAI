import { isSmtpConfigured, sendReminderEmail } from './emailService.ts';
import { db } from './store.ts';

let schedulerHandle: NodeJS.Timeout | null = null;

function computeNextOccurrence(current: Date, recurrence: string, customIntervalDays?: number): Date {
  const next = new Date(current.getTime());
  if (recurrence === 'daily') {
    next.setDate(next.getDate() + 1);
  } else if (recurrence === 'weekly') {
    next.setDate(next.getDate() + 7);
  } else if (recurrence === 'custom') {
    const days = Math.max(1, customIntervalDays ?? 1);
    next.setDate(next.getDate() + days);
  }
  return next;
}

export async function processDueReminders(): Promise<number> {
  const now = new Date();
  const due = await db.listDueReminders(now);
  let processed = 0;

  for (const reminder of due) {
    const user = await db.findUserById(reminder.userId);
    if (!user) continue;

    let deliveredEmail = false;
    if (
      isSmtpConfigured() &&
      reminder.notifyChannels?.email &&
      user.preferences?.notifications?.email
    ) {
      deliveredEmail = await sendReminderEmail(
        user.email,
        `SARA AI Reminder: ${reminder.title}`,
        `${reminder.title}\n\n${reminder.notes ? `Notes: ${reminder.notes}\n` : ''}Scheduled for: ${new Date(reminder.remindAt).toLocaleString('en-US', { timeZone: reminder.timezone || user.preferences.timezone || 'UTC' })}`
      );
    }

    await db.createNotification({
      userId: reminder.userId,
      reminderId: reminder._id,
      title: reminder.title,
      message: reminder.notes || 'Scheduled reminder is due now.',
      type: 'reminder',
      deliveredEmail,
    });

    if (reminder.recurrence && reminder.recurrence !== 'none') {
      const nextDate = computeNextOccurrence(
        new Date(reminder.remindAt),
        reminder.recurrence,
        reminder.customIntervalDays
      );
      await db.updateReminder(reminder.userId, reminder._id, {
        remindAt: nextDate,
        status: 'pending',
        snoozedUntil: null,
        lastTriggeredAt: now,
      });
    } else {
      await db.updateReminder(reminder.userId, reminder._id, {
        status: 'triggered',
        snoozedUntil: null,
        lastTriggeredAt: now,
      });
    }

    processed += 1;
  }

  return processed;
}

export function startReminderScheduler(): void {
  if (schedulerHandle) return;
  // Run immediately once, then every 15 seconds
  void processDueReminders().catch((err) => {
    console.error('[ReminderScheduler] Initial sweep failed:', err);
  });
  schedulerHandle = setInterval(() => {
    void processDueReminders().catch((err) => {
      console.error('[ReminderScheduler] Sweep failed:', err);
    });
  }, 15_000);
}

export function stopReminderScheduler(): void {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}
