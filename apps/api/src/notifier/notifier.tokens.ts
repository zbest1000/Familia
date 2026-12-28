// DI tokens for the queue integrations. Each token resolves to a BullMQ
// Queue created in-process; the actual workers (services/notifier,
// services/ocr-pipeline) run as separate processes that read from Redis.

export const NOTIFIER_QUEUE_TOKEN = "NOTIFIER_QUEUE";
export const ALERT_QUEUE = "notifications";

export const OCR_QUEUE_TOKEN = "OCR_QUEUE";
export const OCR_QUEUE = "ocr-extraction";

// The API does these jobs itself: see src/reminders.
export const REMINDER_QUEUE_TOKEN = "REMINDER_QUEUE";
export const REMINDER_QUEUE = "reminders";

/** Another name in tests, so that several APIs on one Redis server don't take each other's jobs. */
export const reminderQueueName = (): string => process.env.REMINDER_QUEUE_NAME || REMINDER_QUEUE;
