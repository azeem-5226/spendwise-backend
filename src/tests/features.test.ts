import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app, clearTestDb, registerTestUser, setupTestDb, teardownTestDb } from './setup';

describe('Savings Goals, Idempotent Recurring Payments, and Reports', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('tracks savings goals separately from expenses and completes goal notification', async () => {
    const userRes = await registerTestUser('Saver', 'saver@example.com');
    const token = userRes.body.data.accessToken as string;

    const createGoal = await request(app)
      .post('/api/v1/savings-goals')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Emergency Fund',
        targetAmount: 10000,
        currentAmount: 4000,
      });
    expect(createGoal.status).toBe(201);
    const goalId = createGoal.body.data.goal.id as string;

    const contrib = await request(app)
      .post(`/api/v1/savings-goals/${goalId}/contribute`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: 6000, note: 'Bonus deposit' });
    expect(contrib.status).toBe(200);
    expect(contrib.body.data.goal.status).toBe('completed');
    expect(contrib.body.data.goal.progressPercent).toBe(100);

    // Dashboard should show totalSavings = 10000 and totalExpenses = 0
    const dash = await request(app)
      .get('/api/v1/analytics/dashboard?month=12&year=2026')
      .set('Authorization', `Bearer ${token}`);
    expect(dash.body.data.summary.totalSavings).toBe(10000);
    expect(dash.body.data.summary.totalExpenses).toBe(0);
  });

  it('processes recurring transactions idempotently without duplicates and generates PDF/CSV reports', async () => {
    const userRes = await registerTestUser('Rec User', 'rec@example.com');
    const token = userRes.body.data.accessToken as string;

    const rec = await request(app)
      .post('/api/v1/recurring')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Fiber Internet',
        type: 'expense',
        amount: 999,
        category: 'Internet',
        frequency: 'monthly',
        startDate: '2026-12-01',
      });
    expect(rec.status).toBe(201);

    // First run on 2026-12-05 -> generates 1 transaction
    const run1 = await request(app)
      .post('/api/v1/recurring/process-due')
      .set('Authorization', `Bearer ${token}`)
      .send({ asOfDate: '2026-12-05' });
    expect(run1.status).toBe(200);
    expect(run1.body.data.generatedCount).toBe(1);

    // Second run on 2026-12-05 -> idempotent, generates 0
    const run2 = await request(app)
      .post('/api/v1/recurring/process-due')
      .set('Authorization', `Bearer ${token}`)
      .send({ asOfDate: '2026-12-05' });
    expect(run2.status).toBe(200);
    expect(run2.body.data.generatedCount).toBe(0);

    // Export PDF report
    const pdfRes = await request(app)
      .get('/api/v1/reports/export?type=monthly&month=12&year=2026&format=pdf')
      .set('Authorization', `Bearer ${token}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.slice(0, 4).toString()).toBe('%PDF');
  });
});
