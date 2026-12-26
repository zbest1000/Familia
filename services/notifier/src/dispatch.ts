export type NotificationJob = {
  channel: "push" | "email";
  recipientUserId: string;
  copyKey: string;
  // No medical content here, and no name: the queue is outside of the database and its
  // access rules. See docs/04 §8.
};

/**
 * Notifications that have nothing to do with family features. A new kind is not
 * sent while those are off until it is added here.
 */
const NOT_ABOUT_FAMILY = ["push.documentReady", "push.weeklySummary", "push.securityEvent"];

/**
 * Sends a notification. While family features are off, it drops every kind that may
 * belong to them: a job can still be in the queue from before. What it was about is kept in
 * the database.
 */
export function dispatch(
  job: NotificationJob,
  { familyEnabled, send }: { familyEnabled: boolean; send: (job: NotificationJob) => void },
): "sent" | "dropped" {
  if (!familyEnabled && !NOT_ABOUT_FAMILY.includes(job.copyKey)) return "dropped";
  send(job);
  return "sent";
}
