import fs from 'fs';
import path from 'path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../app';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars';
process.env.ENABLE_CRON_JOBS = 'false';

let mongod: MongoMemoryServer;
export const app = createApp();

export async function setupTestDb() {
  mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  await mongoose.connect(uri);
  await mongoose.connection.syncIndexes();
}

export async function clearTestDb() {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
  const uploadDir = path.resolve(process.cwd(), 'uploads/receipts');
  if (fs.existsSync(uploadDir)) {
    for (const f of fs.readdirSync(uploadDir)) {
      fs.unlinkSync(path.join(uploadDir, f));
    }
  }
}

export async function teardownTestDb() {
  await mongoose.disconnect();
  if (mongod) {
    await mongod.stop();
  }
}

export async function registerTestUser(
  fullName: string,
  email: string,
  password = 'Password123'
) {
  const res = await request(app).post('/api/v1/auth/register').send({
    fullName,
    email,
    password,
    confirmPassword: password,
  });
  return res;
}
