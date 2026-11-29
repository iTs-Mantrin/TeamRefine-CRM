import crypto from 'crypto';
import http from 'http';

const baseUrl = process.env.CRM_API_URL ?? 'http://localhost:5000/api';
const marker = `SMOKE-${Date.now()}`;
let token = '';

type Envelope<T> = { success: boolean; data: T; message?: string; error?: { message?: string } };

async function request<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json() as Envelope<T>;
  if (!response.ok || !payload.success) throw new Error(`${method} ${path}: ${payload.error?.message ?? response.statusText}`);
  return payload.data;
}

async function binary(path: string): Promise<Uint8Array> {
  const response = await fetch(`${baseUrl}${path}`, { headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`GET ${path}: ${response.statusText}`);
  return new Uint8Array(await response.arrayBuffer());
}

async function expectFailure(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<void> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) throw new Error(`${method} ${path}: expected failure but received ${response.status}`);
}

const test = async (name: string, fn: () => Promise<void>) => {
  await fn();
  console.log(`PASS ${name}`);
};

async function main() {
  const login = await request<{ accessToken: string; user: { email: string } }>('POST', '/auth/login', {
    email: process.env.CRM_SMOKE_EMAIL ?? 'admin@teamrefinesolutions.com',
    password: process.env.CRM_SMOKE_PASSWORD ?? 'ChangeMe123!',
  });
  token = login.accessToken;
  console.log(`Authenticated as ${login.user.email}`);

  let leadId = '';
  let clientId = '';
  let projectId = '';
  let taskId = '';
  let quotationId = '';
  let paymentId = '';
  let documentId = '';
  let portalId = '';
  let apiKeyId = '';
  let webhookId = '';

  const received: { headers?: http.IncomingHttpHeaders; body?: string } = {};
  const receiver = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      received.headers = req.headers;
      received.body = Buffer.concat(chunks).toString('utf8');
      res.writeHead(204).end();
    });
  });
  await new Promise<void>((resolve) => receiver.listen(5699, '127.0.0.1', resolve));

  try {
    await test('dashboard, settings, analytics, notifications, team, and global search endpoints', async () => {
      await Promise.all([
        request('GET', '/dashboard'), request('GET', '/settings'), request('GET', '/analytics/leads'),
        request('GET', '/analytics/projects'), request('GET', '/analytics/financial'), request('GET', '/notifications?limit=5'),
        request('GET', '/team'), request('GET', '/team/permissions'), request('GET', `/search?q=${encodeURIComponent(marker.slice(0, 5))}`),
      ]);
    });

    await test('lead creation, note, follow-up, list, and conversion', async () => {
      const lead = await request<{ id: string }>('POST', '/leads', {
        fullName: `${marker} Lead`, email: `${marker.toLowerCase()}@example.test`, company: `${marker} Co`,
        source: 'Website', priority: 'High', status: 'New', tags: [marker], description: 'Live smoke-test lead',
      });
      leadId = lead.id;
      await request('POST', `/leads/${leadId}/notes`, { summary: `${marker} lead note`, type: 'Note' });
      await request('POST', `/leads/${leadId}/followups`, { dueDate: new Date(Date.now() + 86400000).toISOString(), type: 'Phone call', notes: marker });
      const listed = await request<{ results: { leads: Array<Record<string, unknown>> } }>('GET', `/search?q=${encodeURIComponent(marker)}`);
      console.log('SEARCH RESULTS:', JSON.stringify(listed.results));
      if (!listed.results.leads.some((lead) => String(lead._id ?? lead.id) === leadId)) throw new Error('Created lead not returned by search');
      const converted = await request<{ client: { id: string } }>('POST', `/leads/${leadId}/convert`);
      clientId = converted.client.id;
    });

    await test('client, project, milestones, tasks, updates, and follow-ups', async () => {
      const project = await request<{ id: string }>('POST', '/projects', {
        name: `${marker} Project`, client: clientId, type: 'Website Development', budget: 50000,
        status: 'Planning', priority: 'High', description: 'Live smoke-test project', technologies: ['TypeScript'],
      });
      projectId = project.id;
      const existing = await request<{ data: Array<{ id: string }> }>(`GET`, `/milestones?project=${projectId}&limit=100`);
      const milestones = existing.data.length
        ? existing.data
        : await request<Array<{ id: string }>>('POST', `/projects/${projectId}/milestones/generate`);
      if (!milestones.length) throw new Error('Default milestones were not generated');
      const task = await request<{ id: string }>('POST', '/tasks', {
        title: `${marker} Task`, project: projectId, status: 'To Do', priority: 'High', clientVisible: true,
        dueDate: new Date(Date.now() + 86400000).toISOString(), description: 'Live smoke-test task',
      });
      taskId = task.id;
      await request('PUT', `/tasks/${taskId}`, { status: 'In Progress', completion: 50 });
      await request('POST', `/projects/${projectId}/updates`, { title: `${marker} update`, description: 'Client-visible test update', visibility: 'Client Visible' });
      const followup = await request<{ id: string }>('POST', '/followups', {
        client: clientId, type: 'Email', dueDate: new Date(Date.now() + 86400000).toISOString(), notes: marker,
      });
      await request('POST', `/followups/${followup.id}/complete`);
      await request('PUT', `/projects/${projectId}/progress`, { progress: 25 });
    });

    await test('quotation, PDF, payment confirmation, and receipt', async () => {
      const quotation = await request<{ id: string }>('POST', '/quotations', {
        client: clientId, project: projectId, expiryDate: new Date(Date.now() + 7 * 86400000).toISOString(),
        items: [{ description: `${marker} service`, quantity: 1, unitPrice: 50000 }], discount: 0, tax: 18,
      });
      quotationId = quotation.id;
      await request('POST', `/quotations/${quotationId}/status`, { status: 'Accepted' });
      if ((await binary(`/quotations/${quotationId}/pdf`)).length < 100) throw new Error('Quotation PDF was empty');
      const payment = await request<{ id: string; confirmed: boolean }>('POST', '/payments', {
        client: clientId, project: projectId, quotation: quotationId, amount: 10000, method: 'Bank Transfer', status: 'Pending',
      });
      paymentId = payment.id;
      if (payment.confirmed) throw new Error('New payment was auto-confirmed');
      const confirmed = await request<{ confirmed: boolean }>('POST', `/payments/${paymentId}/confirm`);
      if (!confirmed.confirmed) throw new Error('Payment confirmation failed');
      if ((await binary(`/payments/${paymentId}/receipt`)).length < 100) throw new Error('Payment receipt was empty');
    });

    await test('document upload and authenticated download', async () => {
      const form = new FormData();
      form.append('file', new Blob([`${marker} document`], { type: 'text/plain' }), 'smoke.txt');
      form.append('name', `${marker} document`);
      form.append('client', clientId);
      form.append('project', projectId);
      form.append('visibility', 'Client Visible');
      const document = await request<{ id: string }>('POST', '/documents', form);
      documentId = document.id;
      const content = new TextDecoder().decode(await binary(`/documents/${documentId}/download`));
      if (!content.includes(marker)) throw new Error('Document download content did not match upload');
    });

    await test('portal access and strictly scoped client-visible data', async () => {
      const portal = await request<{ portal: { id: string }; token: string }>('POST', '/portal-access', { project: projectId });
      portalId = portal.portal.id;
      const portalHeaders = { 'x-portal-token': portal.token };
      const overview = await request<{ project: { id?: string; _id?: string } }>('GET', '/portal', undefined, portalHeaders);
      if (String(overview.project._id ?? overview.project.id) !== projectId) throw new Error('Portal returned a different project');
      const tasks = await request<Array<Record<string, unknown>>>('GET', '/portal/tasks', undefined, portalHeaders);
      if (!tasks.some((task) => String(task._id ?? task.id) === taskId)) throw new Error('Client-visible task not returned by portal');
      const content = new TextDecoder().decode(await (async () => {
        const response = await fetch(`${baseUrl}/portal/documents/${documentId}/download`, { headers: portalHeaders });
        if (!response.ok) throw new Error(`Portal document download: ${response.status}`);
        return new Uint8Array(await response.arrayBuffer());
      })());
      if (!content.includes(marker)) throw new Error('Portal document access failed');
      await request('POST', '/portal/feedback', { authorName: 'Smoke Client', authorEmail: 'smoke@example.test', message: marker }, portalHeaders);
    });

    await test('integration API key, inbound event, signed outbound webhook, delivery log, and revocation', async () => {
      const apiKey = await request<{ apiKey: { id: string }; rawKey: string }>('POST', '/integrations/hub/api-keys', {
        name: `${marker} key`, permissions: ['integrations.read', 'integrations.write'],
      });
      apiKeyId = apiKey.apiKey.id;
      await request('POST', `/integrations/inbound/${marker}.event`, { marker }, { 'x-api-key': apiKey.rawKey });
      const webhook = await request<{ webhook: { id: string }; signingSecret: string }>('POST', '/integrations/hub/webhooks', {
        name: `${marker} webhook`, url: 'http://127.0.0.1:5699/events', events: ['*'], isActive: true,
      });
      webhookId = webhook.webhook.id;
      await request('POST', `/integrations/hub/webhooks/${webhookId}/test`);
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (!received.body || received.headers?.['x-teamrefine-event'] !== 'integration.test') throw new Error('Webhook receiver did not receive the test event');
      const expected = `sha256=${crypto.createHmac('sha256', webhook.signingSecret).update(received.body).digest('hex')}`;
      if (received.headers?.['x-teamrefine-signature'] !== expected) throw new Error('Webhook signature did not verify');
      const deliveries = await request<{ data: Array<{ endpoint?: { id?: string }; status: string }> }>('GET', `/integrations/hub/deliveries?endpoint=${webhookId}`);
      if (!deliveries.data.some((delivery) => delivery.status === 'success')) throw new Error('Successful webhook delivery was not logged');
      await request('POST', `/integrations/hub/api-keys/${apiKeyId}/revoke`);
      await expectFailure('POST', `/integrations/inbound/${marker}.event`, { marker }, { 'x-api-key': apiKey.rawKey });
    });
  } finally {
    if (webhookId) await request('DELETE', `/integrations/hub/webhooks/${webhookId}`).catch(() => undefined);
    if (leadId) await request('DELETE', `/leads/${leadId}`).catch(() => undefined);
    if (paymentId) await request('DELETE', `/payments/${paymentId}`).catch(() => undefined);
    if (quotationId) await request('DELETE', `/quotations/${quotationId}`).catch(() => undefined);
    if (documentId) await request('DELETE', `/documents/${documentId}`).catch(() => undefined);
    if (portalId) await request('DELETE', `/portal-access/${portalId}`).catch(() => undefined);
    if (projectId) await request('DELETE', `/projects/${projectId}`).catch(() => undefined);
    if (clientId) await request('DELETE', `/clients/${clientId}`).catch(() => undefined);
    receiver.close();
  }

  console.log('LIVE SMOKE TEST PASSED');
}

main().catch((error) => {
  console.error('LIVE SMOKE TEST FAILED:', error);
  process.exitCode = 1;
});
