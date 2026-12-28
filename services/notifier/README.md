# services/notifier

Worker for the `notifications` queue. It only writes a log line for now: push (APNs / FCM) and email are not built. With `FAMILY_ENABLED=0` it drops notifications about families (`src/dispatch.ts`), including any still in the queue. Unless `NODE_ENV` is `development` or `test`, it does not start without `REDIS_URL`.

The notifier has no database, so it can't ask whether an account is ready. The API does that when it saves an alert: it adds no job for a recipient whose account is not (`app.ready_recipients()`). **A job that is already in the queue when someone withdraws or is restricted is still taken.** To send for real, the notifier needs a database login of its own, if only to find out where to send to. It must then ask again for each job, about the recipient and the sender, before it sends anything. Emails about signing in and security don't come from here: the API sends them itself, whatever the state of the account.

## Resilience contract

- **Independent process** from the API. Notifier crashes do not affect API.
- **Retries**: 5 attempts with exponential backoff (1m, 2m, 4m, 8m, 16m).
- **Failure absorbed**: in-app inbox always receives the message immediately on `alert.queued → sent`. Push is best-effort secondary.
- **Push payload**: contains zero medical content. See `docs/04 §8`.
- **No outbound circuit breakers yet** (Sprint-0); add them when wiring real APNs/FCM/SES.
