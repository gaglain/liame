<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Email designs remain backward-compatible JSON block arrays; nested sections and document settings are serialized inside that array so existing campaign/template storage remains reusable.
- Reusable email sections use the existing template library, not a separate browser-only store, so they are available across sessions.

- Forms (Tally-like): store fields/settings as JSON on `forms`; public submit runs server-side with admin client after validating against the stored field list — why: anonymous visitors must never read or write tables directly.
- Form file answers store JSON file references as strings in the existing answers; public upload capabilities target one published file question in private form-uploads, submission verifies stored objects, and downloads require an owned submission — why: no anonymous reads or large file buffering in the app server.
- Date polls and timed media comments are form field types (`datepoll`, `media`) whose answers stay plain strings in `form_submissions.answers` ("slot=vote, …" and one "[m:ss] text" line per comment); media files live in the private `form-media` bucket and public pages only get server-signed links, with other participants' answers exposed according to `settings.shareResults` — why: one submission pipeline, CSV export and summary for every question type, and anonymous visitors never read storage or tables directly.
- Orfeo sync: cron /api/public/cron/sync-orfeo runs nightly, copies resources into orfeo_records (deleting rows no longer returned), then imports and enriches contacts once from the mirror; app→Orfeo writes (tasks, notes) go through orfeoWrite and are stored back into orfeo_records — why: orfeo_records stays the single local mirror without duplicate full reads.
- Orfeo quick sync: cron /api/public/cron/sync-orfeo-quick runs every 30 minutes during weekday working hours and upserts changed entities plus tasks; notes use complete, connection-scoped reconciliation shared with full/manual sync — why: edited, deleted or inaccessible notes must not remain stale after a partial recent-note fetch.
- Orfeo note edits fail safely without an outbound write; deletion targets an owned connection's mirrored note and removes the mirror only after upstream success — why: rejected edits and failed deletes must not produce misleading local changes.
- Do not equate Orfeo's API-key-owner private notes with Liame-user privacy — why: a shared integration key does not establish individual authorship or access isolation.
- Chat creation derives ownership from the current authenticated user and grants approved creators direct SELECT on their own channel rows — why: insert-returning cannot rely on a helper querying a row still being inserted.
- Smart sequences (/api/public/cron/run-sequences) and peer-to-peer mailbox warm-up (/api/public/cron/run-warmup) run via managed HTTP schedules using sequence_enrollments and warmup_plans — why: serverless workers are stateless and warm-up exchanges only run across the user's own connected mailboxes.
- Filtered contact lists store their criteria in `contact_lists.filter_rules` and memberships in `contact_list_members` (unioned with `contacts.list_id`) — why: a single Orfeo contact can belong to multiple filtered lists without overwriting its original list.
- CRM creation reads Orfeo POST metadata, validates writable payloads, and checkpoints each upstream identifier in owner-scoped crm_creation_requests before mirroring — why: partial failures must be resumable without recreating people, structures, links or contact info.
- Library files reused as email attachments carry their storage bucket in the attachment JSON (absent = campaign-attachments) and are never deleted when detached — why: one stored file serves many emails and templates.
- Tracked PDFs are opened through the public `/d/$token` reader (share token on `media_assets`); reading time per page is written to `document_views` only by public server functions using the admin client, and the click redirect forwards the recipient token only to our own reader URLs — why: anonymous readers never touch tables or storage, and tracking tokens never leak to other sites.
