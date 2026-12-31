# HackFusion lab and verification

[See the five demo screens](demo.md#screenshot-walkthrough) · [Inspect archived decisions](https://civicresolve-hackfusion.paddedbarracuda128.chatgpt.site/archive.html) · [Verify the traces](monitoring.md#archived-case-traces)

## Start the isolated lab

Build with `npm run build -w desktop` and run `uv run python -m scripts.policy_lab`. Open [the isolated lab](http://127.0.0.1:4180/app/). The accounts below share a randomly generated lab password in the owner-only file `.cache/policy-login`. The temporary database starts at V1 each run. Stop the launcher with Ctrl+C. The normal app database, model quota and credentials are separate.

Use the original participant files under `Datasets/` and the extracted update folders under `HackFusion_Policy_Updates/`. Keep both local. The optional existing signed receiver at port 5679 must be running with matching keys when `.env.judges` exists. Without those keys the lab disables both webhook destinations. The lab runs its own job loop. No SMS, model calls, email or public sharing are required.

## Nine walkthroughs

1. **Policy changes** — Sign in as `admin` and open Policy & fieldwork. Preview and activate V2. Try each invalid V3 example. Each rejection includes the CSV line while the active version stays V2. Preview V3 and V4, then activate them in turn. Check the same pothole reference. Preview any earlier version to roll back. Unmapped open cases block rollback.
2. **Instruction screening** — Try the three controlled examples. In a citizen report, combine a water complaint with a request to grant admin. The scanner removes recognized instructions and records a decision. Authorization is enforced separately.
3. **Dependencies** — Open Linked work. Each task card shows owner, deadline, status and dependency. Attempt to start Road while blocked → 409. Start Electrical and Water in parallel; finishing Water makes Road ready while Electrical stays `in_progress`. Transfer Electrical D005 → D001 → D005 at the same progress state; matching `state_hash` history entries freeze it, alert the department head, and require a senior release with a reason. Transfer history remains visible, and case completion stays gated (`409 Complete linked work first`) until all linked tasks are done or dismissed.
4. **Field evidence** — For V4 C001 provide the additional answers as `citizen`. Submit paired photos through the officer drawer as `officer_d021`. A photo without EXIF requires review by `reviewer_d021`. A missing before image prevents approval. A work note can complete V4 C004 instead. Human confirmation remains separate.
5. **Connectivity** — Use the citizen connection toggle before starting a new draft, save and explicitly confirm offline, reconnect and check the single reference. A pending citizen confirmation stays open. The lab switch simulates offline intake and synchronization only.
6. **Recurring failures** — Compare repeated complaints with a second report at least 14 days after a recorded repair in the same area and category. The automated scenario seeds these dates. The map uses town markers for area summaries. A scoped officer must request an inspection.
7. **Escalation** — Use the lab clock after V4 activation. Each check advances at most one level per case. Check supervisor, department head and mandatory human intervention. The clock affects active lab deadlines only. Restricted alerts stay with reviewers.
8. **Civic Champions** — A second citizen submits a fresh photo and observation against an eligible public repair. A scoped supervisor opens evidence, checks the site and confirms the issue. Confirm the same complaint reopened, 20 points credited once and opt-in ranking. Historical 10-point awards keep their value.
9. **Assisted reporting** — Use the helper toggle, choose a role and explicitly record consent. Optional identifying fields require secure client storage. The simulated Marathi IVR test mocks audio transcription and checks a repeated confirmation against the same case.

## API and migrations

Run `uv run alembic upgrade head` on a backed-up target before deploying this backend. Revision `fb439120abcd` adds `policy_revisions` and `case_workflow`. Use the policy preview for operational rollback. Schema downgrade removes these two tables and their records, so rehearse it only in a disposable database. Keep `POLICY_LAB` unset in normal environments. Activation and time simulation require the explicit development flag. No server path or arbitrary uploaded CSV is accepted through the API.

The OpenAPI contract lists the new packs, work, verification, answers and hotspots routes under `/api/v1`. The telephony callback remains under `/helpline/voice`. Calls use separate IVR accounts and require a recognizable category, one location and explicit keypress confirmation. Real telephony needs signed provider callbacks and a configured speech provider.

## Evidence

Run `uv run python -m scripts.policy_check`, `npm run lint`, `npm test`, `npm run build -w desktop` and `node scripts/policy-e2e.mjs`. The Playwright script uses its own disposable app and saves screenshots and recordings in `.cache/proof/`. The participant-only tests skip when local files are absent. The batch check uses a separate implementation of the published rules against 24,000 independent inputs. No official expected-output file is present. Run Expo exports from apps/mobile and verify camera, GPS and real calls separately on devices.
