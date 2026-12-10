import "dotenv/config";
import { Worker } from "bullmq";
import { prisma } from "./lib/prisma.js";
import { logger } from "./lib/logger.js";
import { redis } from "./jobs/queue.js";
import { sendNotification } from "./services/integrations.js";

const worker=new Worker("notifications",async job=>{
  const notification=await prisma.notification.findUnique({where:{id:job.data.notificationId},include:{user:true}});
  if(!notification) return { skipped:"notification removed" };
  if(notification.status==="delivered") return { skipped:"already delivered" };
  try {
    await sendNotification({channel:notification.channel as "email"|"sms"|"inapp",to:notification.user?.email??"",subject:notification.subject,body:notification.body});
    await prisma.notification.update({where:{id:notification.id},data:{status:"delivered",attempts:job.attemptsMade+1,lastError:null}});
    return { delivered:true };
  } catch(error) {
    await prisma.notification.update({where:{id:notification.id},data:{status:"retrying",attempts:job.attemptsMade+1,lastError:"Delivery provider temporarily unavailable."}});
    throw error;
  }
},{connection:redis,concurrency:8});
worker.on("failed",async(job,error)=>{
  if(!job) return;
  logger.error({jobId:job.id,attempts:job.attemptsMade,err:error.message},"notification job failed");
  if(job.attemptsMade >= Number(job.opts.attempts??1)){
    await prisma.notification.updateMany({where:{id:job.data.notificationId},data:{status:"failed",lastError:"Delivery failed after bounded retries."}});
    await prisma.failedJob.create({data:{queue:"notifications",payload:job.data,error:"Delivery failed after bounded retries.",attempts:job.attemptsMade}}).catch(err=>logger.error({err},"could not record failed notification"));
  }
});
worker.on("completed",job=>logger.info({jobId:job.id},"notification delivered"));
logger.info("RouteSphere notification worker ready");
async function stop(signal:string){logger.info({signal},"worker shutting down");await worker.close();await redis.quit();await prisma.$disconnect();process.exit(0)}
process.on("SIGTERM",()=>void stop("SIGTERM"));process.on("SIGINT",()=>void stop("SIGINT"));
