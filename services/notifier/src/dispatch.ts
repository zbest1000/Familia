export type NotificationJob = {
  channel: "push" | "email";
  recipientUserId: string;
  copyKey: string;
  copyVars?: Record<string, string | number>;
  // No medical content here. See docs/04 §8.
};

/** Notifications that only make sense with family features. */
const FAMILY_COPY = ["push.alertReceived", "push.twoKeyApproval", "push.consentExpiring"];

/**
 * Sends a notification, or drops it if it belongs to family features and they are
 * off: a job can still be in the queue from before. What it was about is kept in
 * the database.
 */
export function dispatch(
  job: NotificationJob,
  { familyEnabled, send }: { familyEnabled: boolean; send: (job: NotificationJob) => void },
): "sent" | "dropped" {
  if (!familyEnabled && FAMILY_COPY.includes(job.copyKey)) return "dropped";
  send(job);
  return "sent";
}
