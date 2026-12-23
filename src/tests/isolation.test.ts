import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app, clearTestDb, registerTestUser, setupTestDb, teardownTestDb } from './setup';

describe('Multi-User Data Isolation & IDOR Protection', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('strictly isolates User A and User B budgets, expenses, analytics, receipts, and exports', async () => {
    const userARes = await registerTestUser('User A', 'usera@example.com');
    const userBRes = await registerTestUser('User B', 'userb@example.com');

    const tokenA = userARes.body.data.accessToken as string;
    const tokenB = userBRes.body.data.accessToken as string;
    const userBId = userBRes.body.data.user.id as string;

    // User A sets ₹30,000 budget and ₹12,000 expenses -> Remaining ₹18,000
    const budgetARes = await request(app)
      .post('/api/v1/budgets')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ month: 12, year: 2026, totalLimit: 30000 });
    expect(budgetARes.status).toBe(201);
    const budgetAId = budgetARes.body.data.budget.id as string;

    // Even if User A tries to inject User B's userId in payload, server must ignore it and scope to User A
    const txARes = await request(app)
      .post('/api/v1/transactions')
      .set('Authorization', `Bearer ${tokenA}`)
      .field('userId', userBId)
      .field('type', 'expense')
      .field('amount', '12000')
      .field('category', 'Food')
      .field('description', 'User A Groceries & Dining')
      .field('date', '2026-12-15')
      .attach('receipt', Buffer.from('fake-png-content'), {
        filename: 'receipt-a.png',
        contentType: 'image/png',
      });
    expect(txARes.status).toBe(201);
    const txAId = txARes.body.data.transaction.id as string;

    // User B sets ₹50,000 budget and ₹20,000 expenses -> Remaining ₹30,000
    const budgetBRes = await request(app)
      .post('/api/v1/budgets')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ month: 12, year: 2026, totalLimit: 50000 });
    expect(budgetBRes.status).toBe(201);

    const txBRes = await request(app)
      .post('/api/v1/transactions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        type: 'expense',
        amount: 20000,
        category: 'Rent',
        description: 'User B Apartment Rent',
        date: '2026-12-10',
      });
    expect(txBRes.status).toBe(201);
    const txBId = txBRes.body.data.transaction.id as string;

    // User A cannot access, update, delete, or fetch receipt of User B's transaction
    expect(
      (await request(app).get(`/api/v1/transactions/${txBId}`).set('Authorization', `Bearer ${tokenA}`)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/transactions/${txBId}`)
          .set('Authorization', `Bearer ${tokenA}`)
          .send({ amount: 1 })
      ).status
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/v1/transactions/${txBId}`).set('Authorization', `Bearer ${tokenA}`)).status
    ).toBe(404);

    // User B cannot access User A's budget or receipt
    expect(
      (await request(app).get(`/api/v1/budgets/${budgetAId}`).set('Authorization', `Bearer ${tokenB}`)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/v1/budgets/${budgetAId}`)
          .set('Authorization', `Bearer ${tokenB}`)
          .send({ totalLimit: 100 })
      ).status
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/v1/budgets/${budgetAId}`).set('Authorization', `Bearer ${tokenB}`)).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/transactions/${txAId}/receipt`)
          .set('Authorization', `Bearer ${tokenB}`)
      ).status
    ).toBe(404);

    // User A can access own receipt
    expect(
      (
        await request(app)
          .get(`/api/v1/transactions/${txAId}/receipt`)
          .set('Authorization', `Bearer ${tokenA}`)
      ).status
    ).toBe(200);

    // Verify User A dashboard analytics
    const dashA = await request(app)
      .get('/api/v1/analytics/dashboard?month=12&year=2026')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(dashA.status).toBe(200);
    expect(dashA.body.data.summary.monthlyBudget).toBe(30000);
    expect(dashA.body.data.summary.totalExpenses).toBe(12000);
    expect(dashA.body.data.summary.remainingBudget).toBe(18000);

    // Verify User B dashboard analytics
    const dashB = await request(app)
      .get('/api/v1/analytics/dashboard?month=12&year=2026')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(dashB.status).toBe(200);
    expect(dashB.body.data.summary.monthlyBudget).toBe(50000);
    expect(dashB.body.data.summary.totalExpenses).toBe(20000);
    expect(dashB.body.data.summary.remainingBudget).toBe(30000);

    // Verify User A CSV export contains only User A's description and never User B's
    const exportA = await request(app)
      .get('/api/v1/reports/export?type=monthly&month=12&year=2026&format=csv')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(exportA.status).toBe(200);
    expect(exportA.text).toContain('User A Groceries & Dining');
    expect(exportA.text).not.toContain('User B Apartment Rent');
  });
});
