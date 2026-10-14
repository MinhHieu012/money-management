import { MAX_AMOUNT } from './lib/constants'
import { localToday } from './lib/date.util'
import { computeGoalProgress } from './lib/goal-progress'
import { t } from './lib/i18n'
import { blankToNull, fail, int, localDate, optional, parse, text } from './http'
import type { Data, GoalContributionRow, GoalRow } from './store'
import { nextId } from './store'

// Savings goals. A goal has a target and a deadline; contributions are records of their
// own that say how much was set aside for it and when. They are never transactions, so
// the balance, the statistics and the budgets do not move with them. How far a goal is
// (lib/goal-progress.ts) is worked out when asked and never stored.

const now = () => new Date().toISOString()
const amount = int(1, MAX_AMOUNT)

const goalFields = { name: text(1, 50, { trim: true }), targetAmount: amount, deadline: localDate }
const contributionFields = { amount, date: localDate, note: blankToNull(text(1, 255)) }

/** Progress depends on the day: the request says which, and only falls back to the clock. */
const todayOf = (query: unknown) => parse(query, { date: optional(localDate) }).date ?? localToday()

const contributionsOf = (data: Data, goalId: number) => data.goalContributions.filter((c) => c.goalId === goalId)

const goalRecord = (goal: GoalRow) => ({ id: goal.id, name: goal.name, targetAmount: goal.targetAmount, deadline: goal.deadline })
const contributionDto = (c: GoalContributionRow) => ({ id: c.id, amount: c.amount, date: c.date, note: c.note })

function goalDto(data: Data, goal: GoalRow, today: string) {
  const contributions = contributionsOf(data, goal.id)
  const saved = contributions.reduce((sum, c) => sum + c.amount, 0)
  return { ...goalRecord(goal), ...computeGoalProgress(goal.targetAmount, saved, goal.deadline, today), contributionCount: contributions.length }
}

function goalById(data: Data, goalId: number): GoalRow {
  const goal = data.goals.find((g) => g.id === goalId)
  if (!goal) throw fail(404, t('goalNotFound'))
  return goal
}

/** A contribution is only reachable through the goal it belongs to. */
function contributionById(data: Data, goalId: number, contributionId: number): GoalContributionRow {
  goalById(data, goalId)
  const contribution = data.goalContributions.find((c) => c.id === contributionId && c.goalId === goalId)
  if (!contribution) throw fail(404, t('goalContributionNotFound'))
  return contribution
}

/** No two goals share a name, which is also what "the same goal" means when a backup is merged. */
function checkNameFree(data: Data, name: string, exceptId?: number) {
  if (data.goals.some((g) => g.name === name && g.id !== exceptId)) throw fail(409, t('goalExists'))
}

/** Every goal with its progress: the ones still open first, nearest deadline on top. */
export function listGoals(data: Data, query: unknown) {
  const today = todayOf(query)
  const done = (goal: { status: string }) => Number(goal.status === 'completed')
  return data.goals
    .map((goal) => goalDto(data, goal, today))
    .sort((a, b) => done(a) - done(b) || (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : a.id - b.id))
}

/** One goal with its progress and its contributions, newest first. */
export function findGoal(data: Data, goalId: number, query: unknown) {
  const today = todayOf(query)
  const contributions = contributionsOf(data, goalId)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id))
    .map(contributionDto)
  return { ...goalDto(data, goalById(data, goalId), today), contributions }
}

export function createGoal(data: Data, body: unknown) {
  const input = parse(body, goalFields)
  checkNameFree(data, input.name)
  const goal: GoalRow = { id: nextId(data, 'goals'), ...input, accountId: null, createdAt: now(), updatedAt: now() }
  data.goals.push(goal)
  return goalRecord(goal)
}

export function updateGoal(data: Data, goalId: number, body: unknown) {
  const input = parse(body, { name: optional(goalFields.name), targetAmount: optional(amount), deadline: optional(localDate) })
  const goal = goalById(data, goalId)
  if (input.name != null) checkNameFree(data, input.name, goalId)
  Object.assign(goal, {
    name: input.name ?? goal.name,
    targetAmount: input.targetAmount ?? goal.targetAmount,
    deadline: input.deadline ?? goal.deadline,
    updatedAt: now(),
  })
  return goalRecord(goal)
}

/** Deleting a goal deletes what was contributed to it: a contribution cannot exist without its goal. */
export function removeGoal(data: Data, goalId: number) {
  goalById(data, goalId)
  data.goals = data.goals.filter((g) => g.id !== goalId)
  data.goalContributions = data.goalContributions.filter((c) => c.goalId !== goalId)
}

export function addContribution(data: Data, goalId: number, body: unknown) {
  const input = parse(body, contributionFields)
  goalById(data, goalId)
  const contribution: GoalContributionRow = {
    id: nextId(data, 'goalContributions'),
    goalId,
    amount: input.amount,
    date: input.date,
    note: input.note ?? null,
    transferId: null,
    createdAt: now(),
    updatedAt: now(),
  }
  data.goalContributions.push(contribution)
  return contributionDto(contribution)
}

export function updateContribution(data: Data, goalId: number, contributionId: number, body: unknown) {
  const input = parse(body, { amount: optional(amount), date: optional(localDate), note: contributionFields.note })
  const contribution = contributionById(data, goalId, contributionId)
  Object.assign(contribution, {
    amount: input.amount ?? contribution.amount,
    date: input.date ?? contribution.date,
    // Undefined keeps the note; null or blank text clears it.
    note: input.note === undefined ? contribution.note : input.note,
    updatedAt: now(),
  })
  return contributionDto(contribution)
}

export function removeContribution(data: Data, goalId: number, contributionId: number) {
  contributionById(data, goalId, contributionId)
  data.goalContributions = data.goalContributions.filter((c) => c.id !== contributionId)
}
