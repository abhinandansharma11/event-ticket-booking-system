import mongoose from 'mongoose';

/**
 * Makes MongoDB itself reject writes to a collection, through a collection validator: any
 * insert or update whose result does not match `validator` fails. This fails a real write
 * inside a transaction without mocking any application code. Undo with acceptWritesTo.
 */
export async function rejectWritesTo(collection: string, validator: object): Promise<void> {
  const db = mongoose.connection.db!;
  const exists = (await db.listCollections({ name: collection }).toArray()).length > 0;
  if (exists) await db.command({ collMod: collection, validator, validationLevel: 'strict' });
  else await db.createCollection(collection, { validator, validationLevel: 'strict' });
}

/** Removes a validator set by rejectWritesTo. */
export async function acceptWritesTo(collection: string): Promise<void> {
  await mongoose.connection.db!.command({ collMod: collection, validator: {} });
}
