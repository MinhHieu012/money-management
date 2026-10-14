import { describe, expect, it } from 'vitest';
import { accountBalances, overdrawn } from './account-balance';

const live = { deletedAt: null };
const data = () => ({
  accounts: [
    { id: 1, openingBalance: 1_000 },
    { id: 2, openingBalance: 0 },
  ],
  transactions: [
    { accountId: 1, type: 'INCOME', amount: 500, ...live },
    { accountId: 1, type: 'EXPENSE', amount: 200, ...live },
    { accountId: 2, type: 'EXPENSE', amount: 50, ...live },
    { accountId: 1, type: 'EXPENSE', amount: 999, deletedAt: '2026-10-01' },
    { accountId: null, type: 'INCOME', amount: 7, ...live },
  ],
  transfers: [{ fromAccountId: 1, toAccountId: 2, amount: 300 }],
});

describe('accountBalances', () => {
  it('adds what came in and takes what went out, transfers included', () => {
    expect([...accountBalances(data())]).toEqual([
      [1, 1_000],
      [2, 250],
    ]);
  });

  it('gives an account without anything what it opened with', () => {
    expect(accountBalances({ ...data(), transactions: [], transfers: [] }).get(2)).toBe(0);
  });
});

describe('overdrawn', () => {
  it('names the account a change pushed below zero', () => {
    const after = data();
    after.transactions.push({ accountId: 2, type: 'EXPENSE', amount: 251, ...live });
    expect(overdrawn(data(), after)).toEqual({ id: 2, balance: -1 });
  });

  it('accepts a change that leaves an account at exactly zero', () => {
    const after = data();
    after.transactions.push({ accountId: 2, type: 'EXPENSE', amount: 250, ...live });
    expect(overdrawn(data(), after)).toBeUndefined();
  });

  it('lets an account that was already below zero rise or stay, but not sink', () => {
    const before = data();
    before.transactions.push({ accountId: 2, type: 'EXPENSE', amount: 400, ...live });
    const risen = data();
    risen.transactions.push({ accountId: 2, type: 'EXPENSE', amount: 300, ...live });
    const sunk = data();
    sunk.transactions.push({ accountId: 2, type: 'EXPENSE', amount: 401, ...live });
    expect(overdrawn(before, risen)).toBeUndefined();
    expect(overdrawn(before, before)).toBeUndefined();
    expect(overdrawn(before, sunk)).toEqual({ id: 2, balance: -151 });
  });

  it('counts an account that did not exist as having held nothing', () => {
    const before = { ...data(), accounts: [{ id: 1, openingBalance: 1_000 }] };
    const after = data();
    after.transactions.push({ accountId: 2, type: 'EXPENSE', amount: 251, ...live });
    expect(overdrawn(before, after)).toEqual({ id: 2, balance: -1 });
  });
});
