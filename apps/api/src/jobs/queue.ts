import { Queue } from "bullmq";
import { Redis } from "ioredis";

export const redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null, lazyConnect: true });
export const notificationQueue = new Queue("notifications", { connection: redis });
export async function enqueueNotification(notificationId: string) {
  await notificationQueue.add("deliver", { notificationId }, { jobId: notificationId, attempts: 5, backoff: { type: "exponential", delay: 1000 }, removeOnComplete: 1000, removeOnFail: false });
}
