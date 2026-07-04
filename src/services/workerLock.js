import { Mutex } from 'async-mutex';

const locks = new Map();

export function getWorkerLock(workerId) {
  const key = workerId.toString();
  if (!locks.has(key)) locks.set(key, new Mutex());
  return locks.get(key);
}
