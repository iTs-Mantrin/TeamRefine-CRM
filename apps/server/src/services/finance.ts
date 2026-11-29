import mongoose, { type ClientSession, type Types } from 'mongoose';
import { Client } from '../models/Client';
import { Project } from '../models/Project';
import { Payment } from '../models/Payment';
import { Quotation } from '../models/Quotation';

export const notDeleted = { deletedAt: null } as const;
export const paidPaymentFilter = { ...notDeleted, confirmed: true } as const;

type TopologyDescription = { logicalSessionTimeoutMinutes?: number | null };

type ProjectFinancialRow = {
  _id: unknown;
  budget?: number;
  quotation?: unknown;
  amountPaid?: number;
  pendingAmount?: number;
};

export interface ProjectFinancialSnapshot {
  projectId: string;
  contractAmount: number;
  paid: number;
  pending: number;
}

function transactionTopology(): TopologyDescription | undefined {
  const connection = mongoose.connection as unknown as {
    client?: { topology?: { description?: TopologyDescription } };
  };
  return connection.client?.topology?.description;
}

function transactionsSupported(): boolean {
  if (mongoose.connection.readyState !== 1) return false;
  const description = transactionTopology();
  return !description || typeof description.logicalSessionTimeoutMinutes === 'number';
}

function isTransactionUnsupported(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /transaction numbers are only allowed|transactions? (?:are|is) not supported|does not support transactions/i.test(message);
}

export type DeferredEffect = () => void | Promise<void>;

export function deferEffects(): { add: (effect: DeferredEffect) => void; flush: () => Promise<void> } {
  const effects: DeferredEffect[] = [];
  return {
    add: (effect) => { effects.push(effect); },
    async flush() {
      for (const effect of effects) await effect();
    },
  };
}

export async function withFinancialTransaction<T>(
  work: (session: ClientSession | undefined) => Promise<T>,
): Promise<T> {
  if (!transactionsSupported()) return work(undefined);

  let session: ClientSession;
  try {
    session = await mongoose.startSession();
  } catch {
    return work(undefined);
  }

  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (error) {
    if (isTransactionUnsupported(error)) return work(undefined);
    throw error;
  } finally {
    await session.endSession().catch(() => undefined);
  }
}

async function resolveContractAmount(
  project: Pick<ProjectFinancialRow, 'quotation' | 'budget'>,
  session?: ClientSession,
): Promise<number> {
  const quotation = project.quotation as Types.ObjectId | string | undefined;
  if (quotation) {
    const quote = await Quotation.findOne({ _id: quotation, ...notDeleted, status: 'Accepted' })
      .select('total')
      .lean()
      .session(session ?? null);
    if (quote) return Number(quote.total || 0);
  }
  return Number(project.budget || 0);
}

export async function resolveProjectContractAmount(
  project: Pick<ProjectFinancialRow, 'quotation' | 'budget'>,
  session?: ClientSession,
): Promise<number> {
  return resolveContractAmount(project, session);
}

async function saveProjectFinancials(
  projectId: string,
  session?: ClientSession,
): Promise<ProjectFinancialSnapshot | undefined> {
  const project = await Project.findById(projectId).session(session ?? null);
  if (!project) return undefined;

  const payments = await Payment.find({ project: projectId, ...paidPaymentFilter })
    .select('amount')
    .lean()
    .session(session ?? null);
  const paid = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const contractAmount = await resolveContractAmount(project, session);
  const pending = Math.max(0, contractAmount - paid);

  project.amountPaid = paid;
  project.pendingAmount = pending;
  await project.save({ validateBeforeSave: false, session });

  return { projectId: String(project._id), contractAmount, paid, pending };
}

export async function recomputeProjectFinancials(projectId: string, session?: ClientSession): Promise<void> {
  await saveProjectFinancials(projectId, session);
}

export async function recomputeClientStats(clientId: string, session?: ClientSession): Promise<void> {
  const client = await Client.findById(clientId).session(session ?? null);
  if (!client) return;

  const projects = await Project.find({ client: clientId, archived: false, ...notDeleted })
    .select('budget quotation amountPaid pendingAmount')
    .lean()
    .session(session ?? null);

  const snapshots = await Promise.all(
    projects.map((project) => saveProjectFinancials(String(project._id), session)),
  );

  const valid = snapshots.filter((item): item is ProjectFinancialSnapshot => Boolean(item));
  const totalProjects = valid.length;
  const totalPaid = valid.reduce((sum, item) => sum + item.paid, 0);
  const totalContractValue = valid.reduce((sum, item) => sum + item.contractAmount, 0);

  client.stats = {
    totalProjects,
    totalContractValue,
    totalPaid,
    pendingAmount: Math.max(0, totalContractValue - totalPaid),
  };
  await client.save({ validateBeforeSave: false, session });
}
