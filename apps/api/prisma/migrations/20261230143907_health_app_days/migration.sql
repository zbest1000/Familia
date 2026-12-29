-- Numbers from Apple Health and Health Connect that are for a whole day, such as the steps.
-- The same day sent again replaces the number. Rows without a day are never the same.

ALTER TABLE "WearableSample" ADD COLUMN "day" DATE;
CREATE UNIQUE INDEX "WearableSample_userId_source_metric_day_key"
  ON "WearableSample"("userId", "source", "metric", "day");
