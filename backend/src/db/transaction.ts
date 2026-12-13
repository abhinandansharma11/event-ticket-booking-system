import mongoose, { type ClientSession } from 'mongoose';

/**
 * Runs `work` in a MongoDB transaction and returns its result. Every write in `work` must
 * pass the given session. The driver commits on success, aborts when `work` throws (the
 * error is rethrown), and retries the whole of `work` on transient errors such as a write
 * conflict with a concurrent transaction. The session is always ended.
 */
export async function runInTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => work(session));
  } finally {
    await session.endSession();
  }
}
