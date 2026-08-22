/**
 * Shared BullMQ queue name for async extraction jobs (D-06).
 *
 * Both the API (enqueue via `Queue.add`) and the worker (`@Processor`) reference
 * this single constant so the queue name can never drift between the two apps.
 */
export const EXTRACTION_QUEUE = 'extraction' as const;
