// ctx.factory.js
import process from 'node:process';
import { taskManager } from './taskmanager.config.ts';

const ctxRegistry = {
  logger: console,
  getTask: (id) => taskManager.getTask(id),
  createTask: async (input, ctx, afterFn) =>
    taskManager.createTask(input, ctx, afterFn),
};

export function extendCtx(key, value) {
  ctxRegistry[key] = value;
}

export async function createCtx(req, requireAuth = true) {
  const ctx = { ...ctxRegistry };

  if (!requireAuth) {
    return { ...ctx, auth: false };
  }

  const headers = req.headers ?? {};
  let authHeader = req.headers['authorization'] ?? '';
  if(authHeader.startsWith('Bearer ')) authHeader = authHeader.replace('Bearer ','');
  const secret = process.env.SECRET_NYNO_API_KEY ?? '';

  if (secret && authHeader === secret) {
    return { ...ctx, auth: true };
  }

  console.log(JSON.stringify({ t: 'unauthorized', ts: Date.now(), d: {} }));
  return null;
}
