/**
 * The job that has a document read. The queue keeps one job for each ID, so however often
 * it is added, nobody reads a document twice at the same time.
 */
export const extractionJob = ({ id, userId }: { id: string; userId: string }) => ({
  name: "extract",
  data: { documentId: id, userId },
  jobId: `ocr-${id}`,
});
