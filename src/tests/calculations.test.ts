import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app, clearTestDb, registerTestUser, setupTestDb, teardownTestDb } from './setup';

describe('Financial Calculations, Budgets & Alert Thresholds', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('keeps income and budget separate, handles integer paise & refunds, and recalculates on updates', async () => {
    const userRes = await registerTestUser('Finance Tester', 'calc@example.com');
    const token = userRes.body.data.accessToken as string;

    // Budget ₹30,000 for Dec 2026; prevent duplicate monthly budget
    const b1 = await request(app)
      .post('/api/v1/budgets')
      .set('Authorization', `Bearer ${token}`)
      .send({
        month: 12,
        year: 2026,
        totalLimit: 30000,
        categoryLimits: [{ category: 'Food', limit: 5000 }],
      });
    expect(b1.status).toBe(201);

    const bDup = await request(app)
      .post('/api/v1/budgets')
      .set('Authorization', `Bearer ${token}`)
      .send({ month: 12, year: 2026, totalLimit: 40000 });
    expect(bDup.status).toBe(409);

    // Income ₹45,000
    await request(app)
      .post('/api/v1/income')
      .set('Authorization', `Bearer ${token}`)
      .send({
        amount: 45000,
        category: 'Monthly Salary',
        description: 'December Salary',
        date: '2026-12-01',
      });

    // Decimal precision expenses: 1999.99 + 0.01 = 2000.00
    const t1 = await request(app)
      .post('/api/v1/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'expense',
        amount: '1999.99',
        category: 'Food',
        description: 'Dinner',
        date: '2026-12-05',
      });
    expect(t1.status).toBe(201);

    await request(app)
      .post('/api/v1/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'expense',
        amount: '0.01',
        category: 'Food',
        description: 'Rounding item',
        date: '2026-12-05',
      });

    // Refund ₹500
    await request(app)
      .post('/api/v1/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'expense',
        amount: 500,
        category: 'Food',
        description: 'Order refund',
        date: '2026-12-06',
        isRefund: true,
      });

    // Void transaction ₹9,000 should NOT count
    await request(app)
      .post('/api/v1/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'expense',
        amount: 9000,
        category: 'Shopping',
        description: 'Cancelled order',
        date: '2026-12-07',
      })
      .then(async (res) => {
        await request(app)
          .patch(`/api/v1/transactions/${res.body.data.transaction.id}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ status: 'void' });
      });

    // Net expenses = 2000 - 500 = 1500
    const dash1 = await request(app)
      .get('/api/v1/analytics/dashboard?month=12&year=2026')
      .set('Authorization', `Bearer ${token}`);
    expect(dash1.body.data.summary.monthlyIncome).toBe(45000);
    expect(dash1.body.data.summary.monthlyBudget).toBe(30000);
    expect(dash1.body.data.summary.totalExpenses).toBe(1500);
    expect(dash1.body.data.summary.remainingBudget).toBe(28500);
    expect(dash1.body.data.summary.netCashFlow).toBe(43500);
    expect(dash1.body.data.summary.budgetUsedPercent).toBe(5);

    // Update t1 from 1999.99 to 22999.99 -> Net expenses = 23000 + 0.01 - 500 = 22500 -> 75% of 30000!
    await request(app)
      .patch(`/api/v1/transactions/${t1.body.data.transaction.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amount: 22999.99 });

    const dash2 = await request(app)
      .get('/api/v1/analytics/dashboard?month=12&year=2026')
      .set('Authorization', `Bearer ${token}`);
    expect(dash2.body.data.summary.totalExpenses).toBe(22500);
    expect(dash2.body.data.summary.budgetUsedPercent).toBe(75);

    // Verify 75% budget alert notification generated once
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${token}`);
    expect(notifRes.body.data.items.length).toBe(1);
    expect(notifRes.body.data.items[0].type).toBe('budget_alert');
    expect(notifRes.body.data.items[0].title).toContain('75%');
  });
});
