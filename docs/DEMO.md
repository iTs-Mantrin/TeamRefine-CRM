# Demo data and sample workflow

## Demo data

`npm run seed` creates clearly labelled `DEMO` records:

- 1 Super Admin (from `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`) and 1 demo team member with a permission matrix
- Default Settings for TeamRefine Solutions, `Asia/Kolkata`, `INR`/`₹`, ID prefixes and notification/portal/theme defaults
- 10 leads across sources/statuses, with activities and follow-ups
- 5 clients (Active/Inactive/Prospect/Completed/Archived mix)
- 6 projects across types/statuses, each with 6 tasks, 10 milestones and 2 updates
- 4 client portal links — raw URLs printed once during seeding
- 5 quotations, 5 payments (unconfirmed), 5 activities, 5 documents, notifications and one portal interaction

Every seeded record has `isDemo: true`. Remove all of them with:

```bash
npm run seed:clear
```

Real records are never touched by `seed:clear`. Demo portal links stop working when demo data is removed.

## 21-step sample workflow

This walkthrough exercises the full system with demo data and can be repeated with real data.

1. **Log in** as the seed Super Admin at `/login`. Verify the dashboard shows eight summary cards, charts and the six dynamic sections.
2. **Open Settings** and confirm company name, `Asia/Kolkata`, `INR` with `₹`, ID prefixes, notification rules, portal rules and theme.
3. **Open Team** and add a Team Member with a restricted permission matrix; log in as them in a private window to verify hidden modules.
4. **Create a lead** with name, company, email, phone, source, service interest, budget, priority and tags.
5. **Drag the lead on the pipeline board** from `New` to `Contacted`; verify the status change activity and audit entry.
6. **Add a note** to the lead with outcome and next action; confirm it appears in the communication history.
7. **Schedule a follow-up** for today, one for tomorrow and one overdue; verify the Today/Upcoming/Overdue views highlight them.
8. **Import leads** from a CSV using the exact template headers from an exported CSV; then export leads and confirm IDs are preserved.
9. **Convert the lead to a client**; verify the lead remains in the pipeline with `Won`, the new client carries the lead ID reference and history is preserved.
10. **Create a project** for that client with type, dates, budget, team and requirements.
11. **Generate the 10 default milestones** from the project detail page and set dates on the first three.
12. **Create tasks** — one internal with `clientVisible:false` and two client-visible — and set an overdue due date on one to verify highlighting.
13. **Post two project updates**: one `Internal`, one `Client Visible`. Verify only the visible one reaches the portal.
14. **Upload two documents** with visibility `Internal` and `Client Visible`; download both as admin.
15. **Create a portal link** on the project's Portal panel. Copy the URL immediately. Test regenerate and confirm the old link is rejected.
16. **Open the portal URL** in a private window. Verify only this project/client's data is visible: overview, visible milestones, visible tasks, visible updates and visible documents.
17. **Submit feedback, a question, a message and a revision request** from the portal; verify admin notifications and the communication timeline.
18. **Approve a milestone** from the portal, then verify `approvedByClient` and the audit entry in the admin project detail.
19. **Create a quotation** with line items, discount and tax; verify computed subtotal/total, download the PDF, mark it `Sent`, then `Accepted`.
20. **Convert the accepted quotation to a project**; verify the project budget comes from the quotation total. Record a payment, confirm it is unconfirmed, then confirm it as admin and verify project/client totals and the receipt PDF.
21. **Run reports** with a date range, review global search, check audit logs, trigger a Google Sheets resync, then run `npm run seed:clear` when the demonstration is finished.

## Notes

- Payments are deliberately never auto-confirmed — step 20 is where money becomes "received".
- The raw portal token is only shown in step 15 (and on regeneration). Treat the printed demo URLs as secrets.
- If Google Sheets credentials are not configured, step 21 will report the integration as not enabled; all other steps still work.
