import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { DEFAULT_MILESTONES, DEFAULT_SETTINGS, PERMISSIONS, ROLE_DEFINITIONS } from '@teamrefine/shared';
import { env } from '../config/env';
import { connectDB, disconnectDB } from '../config/db';
import { logger } from '../config/logger';
import { nextId } from '../utils/idGenerator';
import { generatePortalToken, hashPortalToken } from '../models/PortalAccess';
import {
  Activity, AdminUser, Client, Document, FollowUp, Lead, Milestone, Notification,
  Payment, PortalAccess, PortalInteraction, Project, ProjectUpdate, Quotation, Role, Setting, Task,
} from '../models';

const daysFromNow = (days: number) => new Date(Date.now() + days * 86400000);
const money = (value: number) => value;

async function clearDemoData() {
  const models: mongoose.Model<any>[] = [Activity, Client, Document, FollowUp, Lead, Milestone, Notification, Payment, PortalAccess, PortalInteraction, Project, ProjectUpdate, Quotation, Task, AdminUser];
  let removed = 0;
  for (const Model of models) {
    const result = await Model.deleteMany({ isDemo: true });
    removed += result.deletedCount ?? 0;
  }
  logger.info(`Removed ${removed} demo records`);
}

async function seed() {
  await connectDB();

  if (process.argv.includes('--clear')) {
    await clearDemoData();
    await disconnectDB();
    return;
  }

  await clearDemoData();

  for (const definition of ROLE_DEFINITIONS) {
    const slug = definition.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    await Role.findOneAndUpdate(
      { name: definition.name },
      {
        $set: {
          roleId: `role-${slug}`,
          description: definition.description,
          responsibilities: definition.responsibilities,
          category: definition.category,
          permissions: definition.permissions,
          dataScopes: definition.dataScopes,
          isSystem: true,
          protected: definition.protected,
          isActive: true,
          deletedAt: null,
        },
        $setOnInsert: { name: definition.name, workspaceId: 'main' },
      },
      { upsert: true, new: true },
    );
  }

  const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, env.BCRYPT_ROUNDS);
  let admin = await AdminUser.findOne({ email: env.SEED_ADMIN_EMAIL });
  if (!admin) {
    admin = await AdminUser.create({
      name: 'Aarav Mehta', email: env.SEED_ADMIN_EMAIL, passwordHash,
      role: 'Super Admin', title: 'Founder & Director', isActive: true, isDemo: false,
    });
  }
  const teamMember = await AdminUser.create({
    name: 'Priya Sharma', email: 'priya@teamrefinesolutions.com', passwordHash,
    role: 'Team Member', title: 'Project Manager', permissions: PERMISSIONS.filter((p) => !p.includes('delete') && !p.startsWith('settings') && !p.startsWith('team') && !p.startsWith('integrations')),
    isActive: true, isDemo: true,
  });

  await Setting.findOneAndUpdate(
    { key: 'main' },
    { $setOnInsert: { key: 'main', ...DEFAULT_SETTINGS, email: 'hello@teamrefinesolutions.com', phone: '+91 98765 43210', website: 'https://teamrefinesolutions.com', address: 'India' } },
    { upsert: true },
  );

  const leadSeeds = [
    ['Rohan Kapoor', 'Northstar Retail', 'rohan@northstarretail.in', '+91 98100 10001', 'Website Development', 'LinkedIn', 'Proposal Sent', 'High', '₹2-5 Lakh'],
    ['Sneha Iyer', 'Bloom & Co', 'sneha@bloomco.in', '+91 98100 10002', 'E-commerce Website', 'Instagram', 'Negotiation', 'High', '₹5-10 Lakh'],
    ['Vikram Rao', 'Vertex Logistics', 'vikram@vertexlogistics.in', '+91 98100 10003', 'Custom Software', 'Referral', 'Requirement Received', 'Urgent', '₹10-25 Lakh'],
    ['Ananya Bose', 'Bose Legal', 'ananya@boselegal.in', '+91 98100 10004', 'Website Redesign', 'Website', 'Contacted', 'Medium', '₹1-2 Lakh'],
    ['Karan Malhotra', 'FitLife Studio', 'karan@fitlife.in', '+91 98100 10005', 'Mobile App Development', 'Facebook', 'Meeting Scheduled', 'Medium', '₹5-10 Lakh'],
    ['Meera Nair', 'Cedar Hospitals', 'meera@cedarhospitals.in', '+91 98100 10006', 'Web Application', 'Email', 'Responded', 'High', '₹10-25 Lakh'],
    ['Arjun Bedi', 'Bedi Architects', 'arjun@bediarchitects.in', '+91 98100 10007', 'UI/UX Design', 'WhatsApp', 'New', 'Low', '₹1-2 Lakh'],
    ['Tanya Gupta', 'Gupta Financials', 'tanya@guppafin.in', '+91 98100 10008', 'Web Application', 'Cold outreach', 'Follow-up', 'Medium', '₹2-5 Lakh'],
    ['Nikhil Shah', 'Shah Manufacturing', 'nikhil@shahmfg.in', '+91 98100 10009', 'Custom Software', 'Referral', 'Won', 'High', '₹5-10 Lakh'],
    ['Ishita Verma', 'Verma Interiors', 'ishita@vermainteriors.in', '+91 98100 10010', 'Website Development', 'Other', 'Lost', 'Low', '₹1-2 Lakh'],
  ] as const;

  const leads = [];
  for (const [fullName, company, email, phone, interestedService, source, status, priority, budgetRange] of leadSeeds) {
    leads.push(await Lead.create({
      leadId: await nextId('LEAD'), fullName, company, email, phone,
      whatsapp: phone, location: 'India', businessType: 'Private Limited', interestedService,
      description: `Inquiry for ${interestedService} from ${company}.`, budgetRange,
      source, status, priority, tags: [source, interestedService],
      assignedTo: admin._id, nextFollowUpDate: daysFromNow(3), isDemo: true,
    }));
  }

  const clientSeeds = [
    ['Nikhil Shah', 'Shah Manufacturing', 'nikhil@shahmfg.in', '+91 98100 10009', 'Manufacturing'],
    ['Ritika Agarwal', 'Agarwal Health', 'ritika@agarwalhealth.in', '+91 98100 20001', 'Healthcare'],
    ['Dev Patel', 'Patel Education', 'dev@pateledu.in', '+91 98100 20002', 'Education'],
    ['富士', 'Orbit Technologies', 'contact@orbittech.in', '+91 98100 20003', 'IT Services'],
    ['Simran Kaur', 'Kaur Fashions', 'simran@kaurfashions.in', '+91 98100 20004', 'Retail'],
  ] as const;
  const clients: InstanceType<typeof Client>[] = [];
  for (const [name, company, email, phone, businessCategory] of clientSeeds) {
    clients.push(await Client.create({
      clientId: await nextId('CLIENT'), name: name === '富士' ? 'Aditi Rao' : name, company, email, phone,
      whatsapp: phone, businessCategory, notes: `Demo client record for ${company}.`,
      status: 'Active', onboardedAt: daysFromNow(-90), tags: ['demo', businessCategory],
      isDemo: true,
    }));
  }
  leads[8].convertedToClient = clients[0]._id as never;
  leads[8].convertedAt = new Date();
  await leads[8].save({ validateBeforeSave: false });

  const projectSeeds = [
    ['Shah Manufacturing ERP', clients[0], 'Custom Software', 'Development', 850000, 65, 'High'],
    ['Agarwal Health Patient Portal', clients[1], 'Web Application', 'Testing', 640000, 82, 'High'],
    ['Patel Education LMS', clients[2], 'Website Development', 'Design', 420000, 35, 'Medium'],
    ['Orbit Technologies Redesign', clients[3], 'Website Redesign', 'Client Review', 280000, 90, 'Medium'],
    ['Kaur Fashions Storefront', clients[4], 'E-commerce Website', 'Planning', 550000, 15, 'High'],
    ['Shah Manufacturing Mobile App', clients[0], 'Android App', 'Completed', 375000, 100, 'Low'],
  ] as const;
  const projects: InstanceType<typeof Project>[] = [];
  for (const [name, client, type, status, budget, progress, priority] of projectSeeds) {
    projects.push(await Project.create({
      projectId: await nextId('PROJ'), name, client: client._id, type, status, budget,
      pendingAmount: budget, progress, priority,
      description: `End-to-end ${type.toLowerCase()} engagement for ${client.company}.`,
      requirements: 'Discovery, design, development, QA and deployment.',
      scope: 'UI, frontend, backend, integrations and launch support.',
      startDate: daysFromNow(-75), expectedDeadline: daysFromNow(45),
      assignedTeam: [admin._id, teamMember._id], manager: teamMember._id,
      technologies: ['React', 'Node.js', 'MongoDB'], isDemo: true,
      ...(status === 'Completed' ? { completedDate: daysFromNow(-5), amountPaid: budget, pendingAmount: 0 } : {}),
    }));
  }

  const portalTokens: string[] = [];
  for (let index = 0; index < 4; index += 1) {
    const project = projects[index];
    const token = generatePortalToken();
    const portal = await PortalAccess.create({
      project: project._id, client: project.client, tokenHash: hashPortalToken(token),
      label: `Client Portal - ${project.name}`, isActive: true,
      allowedSections: ['overview', 'projects', 'milestones', 'tasks', 'updates', 'documents', 'quotations', 'payments', 'feedback', 'messages', 'notifications', 'interactions', 'team'],
      isDemo: true,
    });
    project.portalAccess = portal._id as never;
    await project.save({ validateBeforeSave: false });
    portalTokens.push(`${env.PORTAL_BASE_URL}/${token}`);
  }

  const taskTitles = [
    ['Finalize information architecture', 'In Progress', 'Completed', true],
    ['Prepare design system', 'To Do', 'Review', true],
    ['Implement API integration', 'In Progress', 'To Do', false],
    ['Internal code review', 'Review', 'Completed', false],
    ['Client feedback consolidation', 'To Do', 'To Do', true],
    ['Performance optimization', 'Blocked', 'In Progress', false],
  ] as const;
  for (const project of projects) {
    for (const [title, status, completionState, clientVisible] of taskTitles) {
      await Task.create({
        taskId: await nextId('TASK'), title, project: project._id,
        assignedTo: teamMember._id, status,
        priority: 'Medium', completion: completionState === 'Completed' ? 100 : 40,
        dueDate: daysFromNow(Math.floor(Math.random() * 20) - 5),
        clientVisible, internalNotes: clientVisible ? undefined : 'Internal note — never shown in portal.',
        isDemo: true,
      });
    }
    for (const [index, name] of DEFAULT_MILESTONES.entries()) {
      await Milestone.create({
        milestoneId: await nextId('MS'), project: project._id, name, order: index,
        status: index === 0 ? 'Approved' : index <= 3 ? 'Completed' : index === 4 ? 'In Progress' : 'Pending',
        progress: index === 0 ? 100 : index <= 3 ? 100 : index === 4 ? 45 : 0,
        clientVisible: true, dueDate: daysFromNow(index * 7), isDemo: true,
      });
    }
    await ProjectUpdate.create({
      updateId: await nextId('UPD'), project: project._id,
      title: 'Weekly progress summary', description: 'Development is progressing as planned. Next milestone enters review this week.',
      visibility: 'Client Visible', author: teamMember._id, isDemo: true,
    });
    await ProjectUpdate.create({
      updateId: await nextId('UPD'), project: project._id,
      title: 'Internal delivery risk note', description: 'Vendor response time needs follow-up before the next release.',
      visibility: 'Internal', author: admin._id, isDemo: true,
    });
  }

  for (const [index, client] of clients.entries()) {
    const items = [
      { description: 'Discovery & planning', quantity: 1, unitPrice: money(75000), amount: money(75000) },
      { description: 'UI/UX design', quantity: 1, unitPrice: money(125000), amount: money(125000) },
      { description: 'Development & deployment', quantity: 1, unitPrice: money(220000), amount: money(220000) },
    ];
    const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
    await Quotation.create({
      quotationId: await nextId('QUO'), client: client._id, project: projects[index % projects.length]._id,
      date: daysFromNow(-30), expiryDate: daysFromNow(15), items, subtotal,
      discount: 10000, tax: Math.round((subtotal - 10000) * 0.18), total: Math.round((subtotal - 10000) * 1.18),
      status: (['Accepted', 'Sent', 'Draft', 'Viewed', 'Accepted'] as const)[index], terms: '50% advance, 50% on delivery.',
      isDemo: true,
    });
    await Payment.create({
      paymentId: await nextId('PAY'), client: client._id, project: projects[index % projects.length]._id,
      amount: money(75000), date: daysFromNow(-20), dueDate: daysFromNow(-10),
      method: 'Bank Transfer', status: 'Partially Paid', confirmed: true,
      transactionRef: `DEMO-TXN-${index + 1}`, isDemo: true,
    });
    await Payment.create({
      paymentId: await nextId('PAY'), client: client._id, project: projects[index % projects.length]._id,
      amount: money(50000), date: daysFromNow(5), dueDate: daysFromNow(5),
      method: 'UPI', status: 'Pending', confirmed: false, isDemo: true,
    });
    await Activity.create({
      activityId: await nextId('ACT'), type: 'Meeting', client: client._id, project: projects[index % projects.length]._id,
      summary: `Discovery call with ${client.company} to confirm scope and timelines.`,
      outcome: 'Scope agreed', nextAction: 'Share revised quotation', performedBy: admin._id, isDemo: true,
    });
    await Document.create({
      documentId: await nextId('DOC'), name: `Project brief - ${client.company}.pdf`,
      originalName: `project-brief-${index + 1}.pdf`, mimeType: 'application/pdf', size: 245760,
      category: 'Brief', client: client._id, project: projects[index % projects.length]._id,
      visibility: index % 2 === 0 ? 'Client Visible' : 'Internal', uploadedBy: admin._id, isDemo: true,
    });
  }

  for (const [index, lead] of leads.entries()) {
    await Activity.create({
      activityId: await nextId('ACT'), type: index % 2 ? 'Call' : 'Email', lead: lead._id,
      summary: `${index % 2 ? 'Called' : 'Emailed'} ${lead.fullName} regarding ${lead.interestedService}.`,
      performedBy: admin._id, isDemo: true,
    });
  }

  for (const [index, offset] of [-3, 0, 2, 6].entries()) {
    await FollowUp.create({
      followUpId: await nextId('FU'), lead: leads[index]._id,
      type: (['Phone call', 'WhatsApp', 'Email', 'Meeting'] as const)[index],
      dueDate: daysFromNow(offset), time: '11:00',
      notes: 'Confirm requirements and next steps.', status: 'Pending',
      priority: 'High', assignedTo: teamMember._id, isDemo: true,
    });
  }

  for (let index = 0; index < 4; index += 1) {
    await Notification.create({
      type: 'New Lead', title: `Demo notification ${index + 1}`,
      message: 'Sample notification created by the demo seeder.',
      audience: 'admin', recipient: admin._id, link: '/app/leads', isDemo: true,
    });
  }

  const firstPortal = await PortalAccess.findOne({ project: projects[0]._id, isDemo: true });
  if (firstPortal) {
    await PortalInteraction.create({
      kind: 'feedback', portalAccess: firstPortal._id, project: projects[0]._id, client: projects[0].client,
      authorName: 'Demo Client Contact', subject: 'Dashboard feedback',
      message: 'The progress dashboard looks great. Can we add a downloadable weekly report?',
      isDemo: true,
    });
  }

  await disconnectDB();

  logger.info('Demo data seeded successfully');
  console.log('\n=== DEMO CREDENTIALS ===');
  console.log(`Admin: ${env.SEED_ADMIN_EMAIL} / ${env.SEED_ADMIN_PASSWORD}`);
  console.log(`Team:  priya@teamrefinesolutions.com / ${env.SEED_ADMIN_PASSWORD}`);
  console.log('\n=== DEMO PORTAL LINKS (shown once) ===');
  portalTokens.forEach((url, index) => console.log(`${index + 1}. ${url}`));
  console.log('\nAll generated records are marked isDemo: true. Remove with: npm run seed:clear\n');
}

seed().catch(async (error) => {
  logger.error('Seed failed', { error: String(error) });
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
