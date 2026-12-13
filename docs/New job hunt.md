# Group applications by hunt

## Summary

A user will have multiple job hunts in their life. We should support grouping applications by hunts: each application belongs to one hunt, the Hunt page shows a carousel of hunts, the pipeline page is scoped to a single hunt, and a hunt can be ended (closing out open applications) or created.

### Out of scope

Email-worker, deleting a hunt, moving an application between hunts, and re-opening a completed hunt.

## Entities

### `hunts` (new)

| Column | Type | Notes |
|:--|:--|:--|
| hunt_id | uuid | PK |
| user_id | uuid | FK → users, indexed |
| name | string | human readable |
| description | string | nullable |
| start_date | date | |
| end_date | date | nullable |
| status | string | `active` \| `complete`. A user may have multiple `active` hunts |
| created_at | timestamptz | tie-breaker when two hunts share a `start_date` |

Constraints:
* `active` ⇒ `end_date IS NULL`; `complete` ⇒ `end_date IS NOT NULL`
* `end_date >= start_date`
* `UNIQUE (hunt_id, user_id)` (target of the composite FK below)

### `applications` (modified)

| Column | Type | Notes |
|:--|:--|:--|
| hunt_id | uuid | nullable (email-worker doesn't set it yet), indexed |

Constraints:
* FK `(hunt_id, user_id)` → `hunts(hunt_id, user_id)`, `ON DELETE RESTRICT`. Guarantees an application's hunt belongs to the same user, which keeps the denormalized `user_id` safe.
* The web service always sets `hunt_id`.

### Backfill

1. Create `hunts`.
2. One hunt per user that has applications: status `active`, name "My first hunt", `start_date` = user's earliest `application_stage.stage_date` (fall back to today).
3. Add `applications.hunt_id` + index + composite FK.
4. Set `applications.hunt_id` from step 2.

### Stages

New `stage` strings (business layer only, no DB change): `Ghosted`, `Declined`, `Accepted`. Capitalized to match existing values (`Offer`, `Rejected`).

* Terminal: `Rejected`, `Ghosted`, `Declined`, `Accepted`
* In progress: a stage row that is not `Applied`, not `Offer` and not terminal (matches today's `ApplicationPipelineCard` logic, which counts stage rows, not applications). Stage strings are free text (the add-stage dialog has "Other"), so "in progress" must be defined by exclusion.
* Stage lists stay duplicated across files for now (accepted tech debt).

## User experience

### Hunt page (`/hunt`)

* New `HuntCarousel` widget: a horizontally scrolling MUI `Stack` with scroll snapping (no new dependency). One `ApplicationPipelineCard` per hunt.
* Order: active hunts (newest `start_date` first), then completed hunts (newest `end_date` first).
* Chips top right:
  * **Go to active hunt**: the active hunt with the newest `start_date`. Hidden if none is active.
  * **New hunt**: opens `HuntAddDialog` (see Create a hunt).
* Empty state (no hunts): message + create CTA.

### Pipeline card (`ApplicationPipelineCard`)

* Shows the hunt name and interval.
* Funnel is top-down: a vertical stack of bars Applied → In progress → Offers, with widths proportional to count.
* Terminal stages (Rejected, Ghosted, Declined, Accepted) appear as a small footer count.
* "See all" moves from a top chip to a bottom CTA → `/application-pipeline/:huntId`.

### Pipeline page (`/application-pipeline/:huntId`)

* Without `huntId`: redirect to the active hunt with the newest `start_date`; else the most recent hunt; else `/hunt`.
* Header shows hunt name, description, status and interval (`start_date – end_date`, or `start_date – present`).
* Next to the status: **End hunt** CTA (hidden when complete). Opens `HuntEndDialog`.
* Creating an application from this page assigns it to this hunt.

### End a hunt (`HuntEndDialog`)

* Confirmation dialog: ending the hunt adds a terminal stage to every open application (Offer → Declined, everything else → Ghosted).
* If the hunt has Offer applications and none is Accepted, the dialog shows a radio list of those Offer applications plus "None accepted". The chosen one gets an `Accepted` stage before the hunt is completed.
* **Accepted hook**: after `ApplicationStageAddDialog` successfully saves an `Accepted` stage, open `HuntEndDialog` in a congratulatory variant ("Congrats! Want to wrap up this hunt?").

### Create a hunt (`HuntAddDialog`)

* Pre-filled: name "<Mon YYYY> Hunt" (e.g. "Dec 2026 Hunt"), `start_date` today, description empty.
* **Create** → navigates to `/application-pipeline/:huntId` for the new hunt.

## API

All `hunt_id` endpoints verify the hunt belongs to the authenticated user (`404` otherwise). Responses are camelCase, matching existing ones (`appId`, `latestStage`).

| Method | Path | Description | Status Codes |
|:-------|:-----|:------------|:-------------|
| **GET** | `/hunts` | List hunts with per-stage counts (carousel) | `200` |
| **POST** | `/hunts` | Create hunt | `201` |
| **GET** | `/hunts/{hunt_id}/applications` | Applications with latest stage + stages (the old dashboard body, scoped to one hunt) | `200` / `404` |
| **POST** | `/hunts/{hunt_id}/complete` | Complete the hunt | `200` / `404` / `409 (already complete)` |
| ~~GET~~ | ~~`/applications/dashboard`~~ | Removed once nothing uses it | |

Changed: `POST /applications` accepts an optional `huntId`. If omitted, it falls back to the user's active hunt with the newest `start_date`, or `400` if there is none. The backfill gives every existing user with applications an active hunt, and "Create a hunt" ships before "End a hunt", so the current UI never hits the 400.

```
HuntResponse {
  huntId; name; description; status; startDate; endDate;
}

HuntSummaryResponse extends HuntResponse {
  stageCounts { applied; inProgress; offer; rejected; ghosted; declined; accepted }
}
// applied / inProgress / offer count stage ROWS, exactly like today's ApplicationPipelineCard
//   (an app with three interview rows adds 3 to inProgress).
// rejected / ghosted / declined / accepted count APPLICATIONS whose latest stage is that value.

GET /hunts                          -> { hunts: HuntSummaryResponse[] }
GET /hunts/{hunt_id}/applications   -> { hunt: HuntResponse, applications: ApplicationWithStagesResponse[] }
POST /hunts/{hunt_id}/complete      body: { acceptedAppId?: string }  -> HuntResponse
```

`POST /hunts/{hunt_id}/complete` runs in one transaction:
1. If `acceptedAppId` is given (must be in this hunt, latest stage `Offer`), insert an `Accepted` stage for it.
2. For each application whose latest stage is non-terminal, **insert** a new `application_stage` row dated today (never mutate existing rows): `Offer` → `Declined`, otherwise → `Ghosted`.
3. Set `status = complete`, `end_date = today`.

## PR plan

Stacked with `gh stack`. Each PR must build and pass tests on its own. The title is prefixed with its layer tag.

Each PR's **Food for LLM** is read together with **Food for LLM: global** at the end of this doc.

### Set 1: Database

Migrations live in `database/migrations/` (Gradle copies them into the JAR). The latest is `V11`. Hibernate runs with `ddl-auto=validate`, so **no entity changes in this set**. Web service tests are `@WebMvcTest` with mocks and never run migrations, so every PR here is verified by hand against the local Docker database.

#### 1.1 [DB migration] Entity docs
**Summary:** README ERD gains `hunts` and `applications.hunt_id`.
**Verify:** Mermaid renders on GitHub.
**Food for LLM:**
* Edit only the mermaid block under `README.md` → `## Design` → `### Entities`.
* Add a `hunts` block with: `uuid hunt_id PK`, `uuid user_id FK`, `string name`, `text description`, `date start_date`, `date end_date`, `string status`, `timestamp created_at`.
* Add `uuid hunt_id FK` to the `applications` block, directly under `user_id`.
* Add relationships `users ||--o{ hunts : ""` and `hunts ||--o{ applications : ""`, placed next to the existing `users` relationships.
* Don't change any other part of the README.
* Done when: the diff touches only that mermaid block.

#### 1.2 [DB migration] Create `hunts` table
**Summary:** New table with check constraints and `UNIQUE (hunt_id, user_id)`.
**Verify:** `docker compose up -d db`, boot the web service, `\d hunts` shows the constraints.
**Food for LLM:**
* Create `database/migrations/V12__create_hunts.sql`:
  ```sql
  CREATE TABLE hunts (
      hunt_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id     UUID NOT NULL REFERENCES users(user_id),
      name        VARCHAR(255) NOT NULL,
      description TEXT,
      start_date  DATE NOT NULL,
      end_date    DATE,
      status      VARCHAR(20) NOT NULL DEFAULT 'active',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT hunts_status_valid CHECK (status IN ('active', 'complete')),
      CONSTRAINT hunts_end_date_matches_status CHECK (
          (status = 'active' AND end_date IS NULL) OR
          (status = 'complete' AND end_date IS NOT NULL)
      ),
      CONSTRAINT hunts_end_after_start CHECK (end_date IS NULL OR end_date >= start_date),
      CONSTRAINT hunts_id_user_unique UNIQUE (hunt_id, user_id)
  );
  CREATE INDEX idx_hunts_user_id ON hunts (user_id);
  ```
* Match the style of the existing migrations (uppercase SQL keywords, aligned columns).
* Verify locally:
  * `docker compose up -d db`
  * `cd web-service && ./gradlew bootRun` (Flyway runs on boot). Stop it once it's up.
  * `docker compose exec db psql -U jobhunt jobhunt -c '\d hunts'`
* Done when: the migration applies cleanly on a fresh local DB. Paste the `\d hunts` output into the PR description.

#### 1.3 [DB migration] Backfill hunts
**Summary:** One "My first hunt" per user with applications.
**Verify:** Every user with applications has exactly one active hunt.
**Food for LLM:**
* Create `database/migrations/V13__backfill_hunts.sql`:
  ```sql
  INSERT INTO hunts (user_id, name, status, start_date)
  SELECT a.user_id,
         'My first hunt',
         'active',
         COALESCE(MIN(s.stage_date), MIN(s.created_at)::date, CURRENT_DATE)
  FROM applications a
  LEFT JOIN application_stage s ON s.app_id = a.app_id
  GROUP BY a.user_id;
  ```
* Users with no applications get no hunt. That's intended.
* Before running, seed the local DB with at least: one user with applications whose stages have dates, one user whose applications have no stages, and one user with no applications. Put the seed SQL in the PR description, **not** in the repo.
* Verify:
  ```sql
  SELECT u.user_id, count(h.*) FROM users u LEFT JOIN hunts h USING (user_id) GROUP BY u.user_id;
  ```
  Users with applications should show 1, and others 0.
* Done when: the check above passes. Paste the output into the PR description.

#### 1.4 [DB migration] Add `applications.hunt_id`
**Summary:** Nullable column, index, composite FK, backfilled from 1.3.
**Verify:** No application with a user who has a hunt is left with a null `hunt_id`.
**Food for LLM:**
* Create `database/migrations/V14__add_hunt_id_to_applications.sql`:
  ```sql
  ALTER TABLE applications ADD COLUMN hunt_id UUID;

  UPDATE applications a
  SET hunt_id = h.hunt_id
  FROM hunts h
  WHERE h.user_id = a.user_id;

  CREATE INDEX idx_applications_hunt_id ON applications (hunt_id);

  ALTER TABLE applications
      ADD CONSTRAINT fk_applications_hunt
      FOREIGN KEY (hunt_id, user_id) REFERENCES hunts (hunt_id, user_id)
      ON DELETE RESTRICT;
  ```
* The `UPDATE` relies on each user having at most one hunt at this point, which is guaranteed by V13.
* Keep `hunt_id` nullable: the email worker inserts applications without it.
* Don't touch `JobApplication.kt`. It's mapped in 2.2.
* Verify: `SELECT count(*) FROM applications WHERE hunt_id IS NULL;` returns 0 on the seeded DB. Also try inserting an application whose `hunt_id` belongs to another user, and confirm it fails with an FK error.
* Done when: both checks pass, and `./gradlew test` still passes.

### Set 2: Refactor (no behavior change)

Nothing changes for the user in this set. It makes the later sets smaller.

#### 2.1 [Web service] Extract an application query service
**Summary:** Move the dashboard logic into `ApplicationQueryService.applicationsWithStages(userId)`. `/applications/dashboard` calls it. Replace the stage query per application with a single batched query. (A `huntId` parameter is added in 4.1, once the entity has the field.)
**Verify:** The `/applications/dashboard` response is identical before and after. Existing tests pass.
**Food for LLM:**
* Create `ApplicationQueryService.kt` (`@Service`), injecting `ApplicationRepository` and `ApplicationStageRepository`.
  * `fun applicationsWithStages(userId: UUID): List<ApplicationWithStagesResponse>`
  * Load the apps with `findAllByUserId`. If the list is empty, return an empty list without querying stages.
  * Load all their stages in **one** query: add `fun findAllByAppIdIn(appIds: Collection<UUID>): List<ApplicationStage>` to `ApplicationStageRepository`, then group by `appId`.
  * Latest stage: `stageDate` descending with nulls last, then `createdAt` descending. This matches the current `getDashboard` comparator and `findLatestByAppId`. Put it in one function, `latestStageOf(stages)`, because 3.1 and 6.2 reuse it.
* Move the private mappers `toLatestStageResponse`, `toDashboardStageResponse` and `toResponse` from `ApplicationController` into a new `ApplicationMappers.kt` as `internal` extension functions. The controller keeps using them.
* `ApplicationController.getDashboard()` becomes a one-liner that calls the service. The controller now injects `ApplicationQueryService`.
* The response JSON must be unchanged: same fields, same `DashboardResponse` wrapper. The order of `stages` within an app was unspecified before, so it's fine to keep whatever order the query returns.
* Tests:
  * New `ApplicationQueryServiceTest.kt`, a plain JUnit + Mockito unit test with no Spring context. Cover: an empty user (assert the stage repo is never called), latest-stage selection with a null `stageDate` mixed in, a `createdAt` tie-break, and that `findAllByAppIdIn` is called exactly once for several apps.
  * `ApplicationControllerTest.kt`: add `@MockBean lateinit var applicationQueryService: ApplicationQueryService`. `@WebMvcTest` doesn't load `@Service` beans, so every existing test fails without it. Add a `GET /applications/dashboard` test that the service result is returned as JSON.
* Done when: `./gradlew test` passes and `getDashboard` contains no repository calls.

#### 2.2 [Web service] `Hunt` entity and `POST /applications` sets `hunt_id`
**Summary:** Add the `Hunt` entity, `HuntRepository` and `JobApplication.huntId`. New applications get the user's active hunt with the newest `start_date`, or `400` if there is none. The request shape doesn't change.
**Verify:** Creating an application from the current UI still works and lands in the backfilled hunt.
**Food for LLM:**
* `Hunt.kt`: a JPA entity mapped to `hunts`, following the `JobApplication.kt` style (`class` with `val` fields and defaults). Fields: `huntId` (default `UUID.randomUUID()`), `userId`, `name`, `description: String?`, `startDate: LocalDate`, `endDate: LocalDate?`, `status: String`, `createdAt: Instant` (default `Instant.now()`, `updatable = false`). Add `companion object { const val ACTIVE = "active"; const val COMPLETE = "complete" }`.
* `HuntRepository.kt`:
  * `findAllByUserId(userId)`
  * `findByHuntIdAndUserId(huntId, userId)`
  * `findFirstByUserIdAndStatusOrderByStartDateDescCreatedAtDesc(userId, status)`
* `JobApplication.kt`: add `@Column(name = "hunt_id") val huntId: UUID? = null`.
* `ApplicationController`:
  * `createApplication`: look up `findFirstByUserIdAndStatusOrderByStartDateDescCreatedAtDesc(userId, Hunt.ACTIVE)`. If it's null, throw `ResponseStatusException(HttpStatus.BAD_REQUEST, "No active hunt")`. Otherwise set `huntId` on the new entity.
  * **`updateApplication` rebuilds `JobApplication` from scratch. Pass `huntId = existing.huntId`, or every PATCH will null it out.** Check the code for any other `JobApplication(` constructor calls and do the same.
* Don't add `huntId` to any request or response DTO yet (that's 4.1).
* Tests in `ApplicationControllerTest.kt`:
  * Add `@MockBean lateinit var huntRepo: HuntRepository`.
  * Update the existing POST tests to stub the active-hunt lookup.
  * New tests: POST saves an entity with the active hunt's id (use an `ArgumentCaptor`). POST with no active hunt returns 400 and never calls `repo.save`. PATCH preserves `huntId`.
* Done when: `./gradlew test` passes. Then, locally, boot against the migrated DB (Hibernate `validate` must pass), create an application from the UI, and check its `hunt_id` in psql.

#### 2.3 [Frontend] `useApplications()` hook and query-key factory
**Summary:** One hook wraps the dashboard fetch. A query-key factory replaces every raw `["dashboard"]` (`ApplicationPipelineCard`, `ApplicationPipelinePage`, `ApplicationDetailPage`, `ApplicationEditDialog`, `ApplicationCard`, `EmailSettingsPage`).
**Verify:** `grep -r '"dashboard"' frontend/src` only matches the factory. The app behaves the same.
**Food for LLM:**
* Create `frontend/src/api/queryKeys.ts`:
  ```ts
  export const applicationKeys = {
    all: ['applications'] as const,
    dashboard: () => [...applicationKeys.all, 'dashboard'] as const,
  };
  ```
* Create `frontend/src/hunt-dashboard/useApplications.ts`: `export function useApplications() { return useQuery({ queryKey: applicationKeys.dashboard(), queryFn: fetchDashboard }); }`.
* Use the hook in `ApplicationPipelineCard.tsx` and `ApplicationPipelinePage.tsx` in place of their inline `useQuery`.
* Replace every `invalidateQueries({ queryKey: ['dashboard'] })` / `["dashboard"]` with `applicationKeys.all`. That covers `EmailSettingsPage`, `ApplicationEditDialog`, `ApplicationDetailPage` and `ApplicationCard`.
* **Intended side effect, mention it in the PR description:** `ApplicationAddDialog`, `ApplicationStageAddDialog` and `ApplicationDetailPage` already invalidate `['applications']`, which never matched `['dashboard']`, so the pipeline didn't refresh after adding an application or stage. Nesting the dashboard key under `applications` fixes this. Leave those existing `['applications']` calls as they are, or switch them to `applicationKeys.all`. Either is fine.
* Don't touch other keys (`['stages', appId]`, `['application', id]`, `['actionItems']`, etc.).
* Tests: `npm test` must pass. Existing tests mock `../api/applications`, which still works. Add `useApplications.test.tsx` only if it's cheap. Not required.
* Done when: `grep -rnE "['\"]dashboard['\"]" frontend/src` matches only `queryKeys.ts`, and `npm test && npm run lint && npm run build` pass.

#### 2.4 [Frontend] `isTerminalStage()` helper
**Summary:** One helper decides whether a stage is terminal. The pipeline page filter and the pipeline card both use it. For now only `Rejected` counts as terminal.
**Verify:** The pipeline page and card show the same counts as before.
**Food for LLM:**
* Create `frontend/src/stages.ts`:
  ```ts
  export const TERMINAL_STAGES: ReadonlySet<string> = new Set(['Rejected']);
  export const isTerminalStage = (stage?: string): boolean => !!stage && TERMINAL_STAGES.has(stage);
  ```
* `ApplicationPipelineCard.tsx`: the interviews filter becomes `s.stage !== 'Applied' && s.stage !== 'Offer' && !isTerminalStage(s.stage)`.
* `ApplicationPipelinePage.tsx`: the default `visibleApps` filter becomes `!isTerminalStage(app.latestStage?.stage)`.
* Don't change `STAGE_OPTIONS`, `STAGE_COLORS` or the Sankey list. Stage lists stay duplicated (accepted tech debt).
* Tests: `frontend/src/stages.test.ts` covering `'Rejected'`, `'Offer'`, `undefined` and `''`.
* Done when: all frontend checks pass and no other `"Rejected"` comparisons used for filtering remain in those two files.

### Set 3: View hunts on the Hunt page

#### 3.1 [Web service] `GET /hunts`
**Summary:** Hunt list endpoint with stage counts and ownership checks, plus the README API docs for it and the `POST /applications` 400.
**Verify:** curl `GET /hunts` with a local token. The counts match the current pipeline card.
**Food for LLM:**
* `Stages.kt`: `object Stages { const val APPLIED = "Applied"; const val OFFER = "Offer"; val TERMINAL = setOf("Rejected", "Ghosted", "Declined", "Accepted") }`. All four are listed now, even though the UI can't create three of them yet.
* DTOs (in `HuntController.kt`, like the other controllers):
  * `HuntResponse(huntId, name, description, status, startDate, endDate)`, with dates as ISO strings or null.
  * `StageCountsResponse(applied, inProgress, offer, rejected, ghosted, declined, accepted)`, all `Int`.
  * `HuntSummaryResponse` with every `HuntResponse` field **plus** `stageCounts`. It's a flat JSON object, because Kotlin data classes can't extend each other.
  * `HuntsResponse(hunts: List<HuntSummaryResponse>)`.
* `ApplicationQueryService.stageCountsByHunt(userId): Map<UUID, StageCountsResponse>`: one apps query and one batched stage query (reuse `findAllByAppIdIn`). Skip apps with a null `huntId`. The counting rules come from the API section:
  * `applied` / `inProgress` / `offer` count **stage rows**: rows equal to `Applied`; rows not `Applied`, not `Offer` and not in `TERMINAL`; rows equal to `Offer`.
  * The four terminal counts count **applications** whose `latestStageOf` is that value.
* `HuntController` (`@RequestMapping("/hunts")`): `GET` returns `HuntsResponse`. Get the user the same way the other controllers do (`SecurityContextHolder...authentication.name`). Sort on the server: active hunts by `startDate` desc then `createdAt` desc, then complete hunts by `endDate` desc then `createdAt` desc. Hunts with no applications get all-zero counts.
* README → `### API Documentation`: add a `#### Hunts` table with only the `GET /hunts` row. Under `#### Applications`, note on the `POST /applications` row that it returns `400` with no active hunt.
* Tests: `HuntControllerTest.kt`, copying the `@WebMvcTest` + `@Import(SecurityConfig::class, FirebaseTokenFilter::class)` + mocked `FirebaseAuth`/`UserService` setup from `ApplicationControllerTest`. Cover: 401 without a token, an empty list, and the ordering. Add counting tests to `ApplicationQueryServiceTest`: three interview rows → `inProgress = 3`, a latest stage of `Rejected` → `rejected = 1`, and free-text stages like "Other: chat" count as in progress.
* Done when: tests pass and a curl against the local DB returns your backfilled hunt with sensible counts.

#### 3.2 [Frontend] Hunt carousel and top-down funnel card
**Summary:** README Features updated for hunts. `HuntCarousel` on `/hunt` uses `GET /hunts`, with the "Go to active hunt" chip and the empty state. The card is redesigned. "See all" still links to `/application-pipeline` until set 4.
**Verify:** The carousel scrolls, active hunts come first, and the counts match.
**Food for LLM:**
* `frontend/src/api/hunts.ts`: types `HuntStatus = 'active' | 'complete'`, `Hunt`, `StageCounts`, `HuntSummary` (= `Hunt & { stageCounts: StageCounts }`), plus `fetchHunts(): Promise<HuntSummary[]>`, which unwraps `{ hunts }`. Follow the style of `api/applications.ts`.
* `queryKeys.ts`: add `huntKeys = { all: ['hunts'] as const }` and `invalidateApplicationData(qc: QueryClient)`, which invalidates both `applicationKeys.all` and `huntKeys.all`. Replace every application/stage-changing invalidation (`ApplicationAddDialog`, `ApplicationStageAddDialog`, `ApplicationEditDialog`, `ApplicationCard`, `ApplicationDetailPage`, `EmailSettingsPage` sync) with `invalidateApplicationData(qc)` so the carousel counts stay fresh.
* `frontend/src/hunt-dashboard/huntFormat.ts`: `formatHuntInterval(startDate, endDate?)` → `"Dec 1, 2026 – present"` or `"Dec 1, 2026 – Mar 3, 2027"`. Use `toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })`. Parse `YYYY-MM-DD` as a local date, not UTC, so it doesn't shift by a day. Add unit tests.
* `ApplicationPipelineCard.tsx`: now takes `{ hunt: HuntSummary }` and does no fetching. Remove `useApplications` from it.
  * Header: hunt name (keep the existing title typography), with `formatHuntInterval` underneath in place of "Real-time conversion flow".
  * Funnel, top to bottom: three rows (Applied, In progress, Offers). Each row has a label and count on the left and a bar on the right. Bar width is `max(8%, count / applied * 100%)`, Applied is always 100%, and if `applied` is 0 every bar is 8%. Reuse the current colors: `primarySubtle` for Applied, `primaryFixed` for In progress, `${success}26` for Offers.
  * Footer: a small row like `Rejected 3 · Ghosted 1`. Show only non-zero terminal counts, and hide the row when all are zero.
  * Bottom CTA: a full-width text `Button` labeled "See all" that navigates to `/application-pipeline`. Remove the top-right chip.
  * Keep the `Paper` styling and the decorative orb.
* `HuntCarousel.tsx`: `useQuery({ queryKey: huntKeys.all, queryFn: fetchHunts })`.
  * Header row: title "Your hunts" on the left. On the right, a "Go to active hunt" `Chip` that navigates to `/application-pipeline`, rendered only if some hunt has `status === 'active'`.
  * Loading: `CircularProgress`.
  * Empty: text "No hunts yet." (the create CTA arrives in 5.2).
  * List: `Box` with `display: flex`, `gap: 3`, `overflowX: auto`, `scrollSnapType: 'x mandatory'`. Each card wrapper gets `flex: '0 0 min(100%, 520px)'` and `scrollSnapAlign: 'start'`. Render in server order and don't re-sort.
* `HuntPage.tsx`: replace `<ApplicationPipelineCard />` with `<HuntCarousel />` in the bento grid. Don't change anything else on the page.
* README → `### Job hunt tracking`: add a bullet "Group applications into hunts; browse past and current hunts on the Hunt page".
* Tests: rewrite the pipeline-related parts of `HuntPage.test.tsx` to mock `../api/hunts`. Cover: the progressbar while pending, "No hunts yet." for an empty list, cards rendered in the given order, the chip hidden when no hunt is active, and the footer showing only non-zero counts. If `HuntPage.test.tsx` was already failing on `main` before this set, say so in the PR description and fix only what this PR touches.
* Done when: all frontend checks pass.

### Set 4: View a hunt on the Pipeline page

#### 4.1 [Web service] `GET /hunts/{hunt_id}/applications` and optional `huntId`
**Summary:** A thin wrapper over `ApplicationQueryService` with `huntId`. `POST /applications` accepts an optional `huntId`, validated against the user. Responses include `huntId`.
**Verify:** For a user with one hunt, the response has the same applications as `/applications/dashboard`. Another user's hunt returns 404.
**Food for LLM:**
* `ApplicationQueryService.applicationsWithStages(userId: UUID, huntId: UUID? = null)`. When `huntId` is set, use a new `ApplicationRepository.findAllByUserIdAndHuntId(userId, huntId)`.
* `HuntController`: `GET /{huntId}/applications` → `HuntApplicationsResponse(hunt: HuntResponse, applications: List<ApplicationWithStagesResponse>)`. An unparseable UUID or a hunt not found by `findByHuntIdAndUserId` returns 404, the same pattern as `ApplicationController.getApplication`.
* Add `huntId: String?` to `ApplicationResponse` and `ApplicationWithStagesResponse`, and fill it in in the mappers.
* `CreateApplicationRequest.huntId: String? = null`. When it's set: parse it and look it up with `findByHuntIdAndUserId`, returning `400 "Unknown hunt"` if that fails. Applications may be added to a complete hunt. When it's not set, keep the 2.2 fallback.
* README: add the `GET /hunts/{hunt_id}/applications` row, and mention the optional `huntId` on `POST /applications`.
* Tests: 404 for another user's hunt (the repo returns null), 404 for a bad UUID, the wrapped response shape, POST with a valid `huntId` skipping the fallback lookup, and POST with an unknown `huntId` returning 400.
* Done when: `./gradlew test` passes.

#### 4.2 [Frontend] `/application-pipeline/:huntId` route and header
**Summary:** Add the path param and the redirect rules. `useApplications(huntId)` switches to the new endpoint. The header shows the hunt name, status and interval. "See all", "Go to active hunt" and the detail page's back links point at the hunt. Creating an application from the pipeline page sends `huntId`.
**Verify:** `/application-pipeline` redirects correctly in all three cases (active hunt, only completed hunts, no hunts). "present" shows for active hunts.
**Food for LLM:**
* `api/hunts.ts`: `fetchHuntApplications(huntId): Promise<{ hunt: Hunt; applications: ApplicationWithStages[] }>`. `api/applications.ts`: add `huntId?: string` to `Application` and `CreateApplicationInput`.
* `queryKeys.ts`: `applicationKeys.hunt = (huntId: string) => [...applicationKeys.all, 'hunt', huntId] as const`.
* `useApplications(huntId: string)` now uses `fetchHuntApplications` with `applicationKeys.hunt(huntId)` and `enabled: !!huntId`. Keep `fetchDashboard` and `applicationKeys.dashboard` exported (removed in 4.3).
* `huntFormat.ts`: `pickDefaultHunt(hunts: HuntSummary[]): HuntSummary | undefined`. It returns the first active hunt, else the first hunt, else `undefined`. The server order already puts the newest first. Add unit tests for all three cases.
* `PipelineRedirect.tsx`: fetches hunts, shows `CircularProgress` while loading, then `<Navigate replace to={`/application-pipeline/${hunt.huntId}`} />`, or `<Navigate replace to="/hunt" />` when there are no hunts.
* `App.tsx`: inside `ProtectedRoute`, `/application-pipeline` → `<PipelineRedirect />` and `/application-pipeline/:huntId` → `<ApplicationPipelinePage />`.
* `ApplicationPipelinePage.tsx`:
  * Read `huntId` with `useParams` and call `useApplications(huntId)`.
  * Header: title = `hunt.name` (in place of "The Hunt Dashboard"). The subtitle row has an MUI `Chip` (`Active` or `Complete`), `formatHuntInterval(...)` and, if present, the description. Keep the EmailSync and New Application buttons.
  * On 404, render "Hunt not found" with a link to `/hunt`.
  * Pass `huntId` to `ApplicationAddDialog`.
* `ApplicationAddDialog.tsx`: an optional `huntId?: string` prop, included in the create input when set. On a `400` response, show "Start a hunt before adding applications." (the same pattern as the existing 409 `duplicateError`). `HuntPage` doesn't pass `huntId`.
* `ApplicationPipelineCard` "See all" → `/application-pipeline/${hunt.huntId}`. The `HuntCarousel` chip → `/application-pipeline/${firstActive.huntId}`.
* `ApplicationDetailPage.tsx`: the three `navigate("/application-pipeline")` calls go to `/application-pipeline/${app.huntId}` when `app?.huntId` is set, and otherwise stay as they are (the redirect handles it).
* NavBar's `/application-pipeline` link stays as it is (the redirect handles it).
* Tests: `PipelineRedirect` covering all three cases, `pickDefaultHunt`, the pipeline page header showing the name, the status chip and "present", and the 404 state.
* Done when: all frontend checks pass.

#### 4.3 [Web service] Remove `/applications/dashboard`
**Summary:** Delete the endpoint, `fetchDashboard` and the dashboard query key. Move any remaining tests to `GET /hunts/{hunt_id}/applications`.
**Verify:** `./gradlew test` and `npm test` pass, and the app works end to end.
**Food for LLM:**
* Backend: delete `getDashboard` and `DashboardResponse` from `ApplicationController`, and its test from 2.1. Make `huntId` **required** in `ApplicationQueryService.applicationsWithStages`. Remove `ApplicationQueryService` from `ApplicationController`'s constructor if nothing else uses it there.
* Frontend: delete `fetchDashboard`, `DashboardData` and `applicationKeys.dashboard`. Fix any test that mocks them.
* README: delete the `GET /applications/dashboard` row.
* This PR touches both layers. Keep the title tag `[Web service]`.
* Done when: `grep -rn "applications/dashboard\|fetchDashboard\|DashboardResponse" web-service/src frontend/src README.md` returns nothing, and all checks for both layers pass.

### Set 5: Create a hunt

Ships before "End a hunt", so a user who ends their only hunt can always start a new one.

#### 5.1 [Web service] `POST /hunts`
**Summary:** Create endpoint with validation.
**Verify:** Tests pass. A new hunt appears in `GET /hunts`.
**Food for LLM:**
* `CreateHuntRequest(name: String, description: String? = null, startDate: String)`.
* Validation, returning `400` with a message for each: `name` is blank after trimming or longer than 255 characters, or `startDate` isn't ISO `YYYY-MM-DD`. Store the trimmed name and a blank description as null.
* Save with `status = Hunt.ACTIVE` and `endDate = null`. Return `201` with a `HuntResponse`.
* README: add the `POST /hunts` row.
* Tests: 201 happy path (capture the saved entity), each 400 case, and 401 without auth.
* Done when: `./gradlew test` passes.

#### 5.2 [Frontend] "New hunt" chip and `HuntAddDialog`
**Summary:** Pre-filled dialog that navigates to the new hunt's pipeline.
**Verify:** Create a hunt, land on its empty pipeline, and add an application to it.
**Food for LLM:**
* `api/hunts.ts`: `createHunt({ name, description?, startDate }): Promise<Hunt>`.
* `HuntAddDialog.tsx`, with props `{ open, onClose }`. Follow the structure of `ApplicationAddDialog.tsx` (MUI `Dialog`, `useMutation`, reset on close).
  * Fields: Name, defaulting to `` `${month} ${year} Hunt` `` where `month = today.toLocaleString('en-US', { month: 'short' })` (e.g. "Dec 2026 Hunt"). Description: multiline, optional. Start date: `type="date"`, defaulting to today with the same `todayIso` helper the other dialogs use.
  * Create is disabled while the mutation is pending or the name is blank. On success: `invalidateApplicationData(qc)`, close, then `navigate(`/application-pipeline/${hunt.huntId}`)`. On error, show the server message.
* `HuntCarousel.tsx`: add a "New hunt" `Chip` next to "Go to active hunt" (always visible) that opens the dialog. The empty state gets a "Start a hunt" `Button` that opens the same dialog.
* Tests: the default name for a fixed date (`vi.setSystemTime`), submitting calls `createHunt` with the trimmed values and navigates, and both entry points open the dialog.
* Done when: all frontend checks pass.

### Set 6: End a hunt

#### 6.1 [Frontend] New stages
**Summary:** `Ghosted`, `Declined` and `Accepted` added to the add-stage dialog, colors and Sankey. `isTerminalStage()` treats all four terminal stages as closed.
**Verify:** You can add each new stage, and the pipeline page hides terminal applications.
**Food for LLM:**
* `ApplicationStageAddDialog.tsx` `STAGE_OPTIONS`: insert `'Accepted'`, `'Declined'`, `'Ghosted'` after `'Rejected'` and before `OTHER`.
* `ApplicationSankeyGraph.tsx` `STAGE_OPTIONS`: append `'Accepted'`, `'Declined'`, `'Ghosted'` after `'Rejected'`.
* `colors.ts` `STAGE_COLORS`: `Accepted: successDark`, `Declined: warning`, `Ghosted: outlineVariant`.
* `stages.ts`: `TERMINAL_STAGES` = `Rejected`, `Ghosted`, `Declined`, `Accepted`.
* Don't change `ApplicationCard`'s "Rejected" quick action.
* Tests: update `stages.test.ts` for the four terminal stages. Add a Sankey test that an app ending in `Ghosted` produces a link into it.
* Done when: all frontend checks pass.

#### 6.2 [Web service] `POST /hunts/{hunt_id}/complete`
**Summary:** The transactional complete with optional `acceptedAppId`.
**Verify:** Tests cover the Offer→Declined, open→Ghosted and terminal-untouched cases, plus the 409 response.
**Food for LLM:**
* `CompleteHuntRequest(acceptedAppId: String? = null)`. The body is optional: `@RequestBody(required = false)`.
* `HuntService.kt` (`@Service`) with `@Transactional fun completeHunt(userId, huntId, acceptedAppId: UUID?): HuntResponse`. Keep the controller thin.
  1. Look up the hunt with `findByHuntIdAndUserId`, returning 404 if it's missing. If `status == COMPLETE`, return 409.
  2. Load the hunt's applications and all their stages (batched, reusing `latestStageOf`).
  3. If `acceptedAppId` is set, it must be one of this hunt's apps with latest stage `Offer`, otherwise return 400. Insert `ApplicationStage(appId, stage = "Accepted", stageDate = today)`.
  4. For every **other** app whose latest stage is null or not in `Stages.TERMINAL`, insert a stage dated today: `Declined` if the latest is `Offer`, otherwise `Ghosted`. Never update or delete existing stage rows.
  5. Save the hunt with `status = COMPLETE` and `endDate = maxOf(today, startDate)`. This respects the `end_date >= start_date` check when the start date is in the future. `Hunt` uses `val` fields, so build a new instance like `updateApplication` does, copying `createdAt`.
  * `today` = `LocalDate.now()`.
* Controller: an invalid UUID in the path returns 404 and an invalid `acceptedAppId` returns 400. Returns 200 with a `HuntResponse`.
* README: add the `POST /hunts/{hunt_id}/complete` row.
* Tests: `HuntServiceTest` (unit, Mockito) covering: Offer → Declined, Interview → Ghosted, an app with no stages → Ghosted, Rejected/Accepted untouched, `acceptedAppId` → Accepted with no Declined for that app, an `acceptedAppId` not at Offer → 400, already complete → 409, and a future `startDate` → `endDate = startDate`. Controller tests cover the 401, 404 and 409 mapping.
* Done when: `./gradlew test` passes.

#### 6.3 [Frontend] End hunt CTA and `HuntEndDialog`
**Summary:** CTA in the pipeline header. The dialog includes the offer radio list.
**Verify:** End a test hunt, and its applications show the new terminal stages.
**Food for LLM:**
* `api/hunts.ts`: `completeHunt(huntId, acceptedAppId?): Promise<Hunt>`.
* `HuntEndDialog.tsx`, with props `{ open, onClose, hunt: Hunt, applications: ApplicationWithStages[], variant?: 'confirm' | 'congrats' }`.
  * Body: "Ending this hunt will mark N open applications as Ghosted and M offers as Declined." Compute N and M with `isTerminalStage` and `latestStage`.
  * If some app's latest stage is `Offer` and none is `Accepted`: show a `RadioGroup` with one option per Offer app (`Company — Role`) plus "None accepted". Nothing is selected by default, and "End hunt" is disabled until a choice is made. The chosen app is sent as `acceptedAppId`, and the counts text updates (that app no longer counts as declined).
  * Buttons: "Cancel" and "End hunt" (color `error`). On success: `invalidateApplicationData(qc)`, then close.
  * Variant `congrats`: title "Congratulations on your offer!" and body "Want to wrap up this hunt?" with the same counts line. No radio list, because an Accepted app exists by definition. Buttons: "Not yet" and "End hunt".
* `ApplicationPipelinePage.tsx`: an "End hunt" `Button` (outlined) next to the status chip, rendered only when `hunt.status === 'active'`. It opens the dialog with the page's hunt and applications.
* Tests: the counts text, the radio list appearing only when expected, the disabled-until-chosen behavior, the payload including `acceptedAppId`, and the CTA hidden for a complete hunt.
* Done when: all frontend checks pass.

#### 6.4 [Frontend] Accepted hook
**Summary:** Saving an `Accepted` stage opens the congratulatory `HuntEndDialog`.
**Verify:** Add Accepted to an application, and the dialog appears.
**Food for LLM:**
* `ApplicationStageAddDialog.tsx`: an optional `onStageAdded?: (stage: string) => void` prop, called in the mutation's `onSuccess` with the saved stage name before `handleClose()`.
* It's used in two places, and both get the same wiring:
  * `ApplicationCard.tsx` (pipeline list)
  * `ApplicationDetailPage.tsx`
  
  When `stage === 'Accepted'` and `app.huntId` is set, open `HuntEndDialog` with `variant="congrats"`. Load the hunt and its applications with `useApplications(app.huntId)`, and only open the dialog if that hunt is `active`.
* Only the add flow triggers it. Editing an existing stage to `Accepted` doesn't. Note this in the PR description as a follow-up.
* Tests: adding `Accepted` opens the congrats dialog, adding any other stage doesn't, and a complete hunt doesn't trigger it.
* Done when: all frontend checks pass.

## Food for LLM: global

Read this before every PR. The PR's own **Food for LLM** adds to these rules and never overrides the **Never** list.

### Shared names

Use these names exactly, so that PRs written by different agents fit together.

| Name | Where | Introduced |
|:--|:--|:--|
| `Hunt`, `HuntRepository` | `web-service/src/main/kotlin/com/jobhunt/` | 2.2 |
| `ApplicationQueryService` | same | 2.1 |
| `Stages` (Kotlin object with `TERMINAL`) | same, `Stages.kt` | 3.1 |
| `HuntController`, `HuntService` | same | 3.1 / 6.2 |
| `applicationKeys`, `huntKeys`, `invalidateApplicationData()` | `frontend/src/api/queryKeys.ts` | 2.3 / 3.2 |
| `useApplications()` | `frontend/src/hunt-dashboard/useApplications.ts` | 2.3 |
| `TERMINAL_STAGES`, `isTerminalStage()` | `frontend/src/stages.ts` | 2.4 |
| `api/hunts.ts`, `huntFormat.ts` (`formatHuntInterval`, `pickDefaultHunt`) | `frontend/src/api/`, `frontend/src/hunt-dashboard/` | 3.2 / 4.2 |

### Every PR

* **Read first:** follow `CLAUDE.md`, and read the README `Project overview` and `Design` sections. Then read only the files your PR names, plus anything they import that you need. Don't explore the rest of the repo.
* **Context from this doc:** the Entities, User experience and API sections are the spec. If your PR's prompt contradicts them, follow the prompt and note the contradiction under `QUESTION:`.
* **Checks:** run the checks for the layer you touched after every meaningful change, not only at the end:
  * Web service: `cd web-service && ./gradlew test`
  * Frontend: `cd frontend && npm test && npm run lint && npm run build`
  * DB migration: the manual checks in the PR's prompt, against local Docker.
  * A PR that touches both layers runs both.
* **Baseline:** failures already recorded in the baseline (see Overnight execution) aren't yours to fix unless the prompt says so. Don't let them hide new failures: compare against the baseline list.
* **Commits:** stage files by name and never `git add -A` or `git add .`. One or more commits per PR, with messages like `[Web service] Add GET /hunts`.
* **PR description:** what changed (bullets), how it was verified (commands plus results), deviations from the prompt, `QUESTION:` lines, and follow-ups.
* **Ambiguity:** don't guess. Take the most conservative option and add a `QUESTION:` line to the PR description.
* **Scope:** stay within the PR's summary. Note follow-ups in the PR description instead of doing them. No drive-by refactors, renames or formatting changes in files you don't need to touch.
* **Processes:** stop every process you start (`bootRun`, `npm run dev`) before you finish. Leave the Docker `db` container running.
* **Never:**
  * merge a PR, push to `main`, or force-push a branch you didn't create in this run
  * connect to the prod database or use any prod credentials (the README's prod psql command is off limits)
  * run migrations against anything but local Docker
  * edit an already-applied migration file (`V1`–`V11`, or one from an earlier PR in this run). Fix forward with a new migration.
  * change files outside the repo, or global git, gh or npm config

### Overnight execution

The run uses one **orchestrator** (the main session) and one fresh **subagent per PR**. The orchestrator keeps its own context small and never writes feature code itself.

**Before starting (orchestrator):**
1. Run `gh extension install github/gh-stack` if `gh stack` is missing. Read `gh stack --help` and use its commands for creating and pushing stacked branches. Don't improvise the stacking with raw git if `gh stack` can do it.
2. Make sure the working tree is clean on an up-to-date `main`. If it isn't, stop and report.
3. Run `docker compose up -d db` and wait until it accepts connections.
4. **Baseline:** run all checks on `main`. Record the results in the status file under `## Baseline`.
5. Create the status file `.overnight/status.md`, and add `.overnight/` to `.git/info/exclude` (a local ignore, so the repo doesn't change).

**For each PR, in order (orchestrator):**
1. Start a subagent with: this global section, the PR's heading, Summary, Verify and Food for LLM verbatim, the branch it must build on, and the latest set handoff notes. Don't paste the rest of the doc. The subagent can read the Entities, User experience and API sections itself if it needs them.
2. The subagent creates the branch `hunt/<pr-number>-<short-slug>` (e.g. `hunt/2.1-application-query-service`) on top of the previous PR's branch, does the work, runs the checks, commits, pushes, and opens a **draft** PR titled `<tag> <PR heading>`.
3. The subagent returns a report of at most 15 lines: branch, PR URL, check results, deviations, `QUESTION:` lines. No diffs, no full test logs.
4. The orchestrator re-runs the checks for that PR's layer on the pushed branch. It doesn't trust the report alone.
5. The orchestrator appends one line to the status file: `<pr> | <branch> | <PR URL> | pass/fail | questions: n`.

**At the end of each set (orchestrator):**
* Run **all** checks (both layers) on the set's last branch.
* Write handoff notes in the status file: 5–10 lines on what exists now (new files, functions, endpoints) and any deviation later PRs must know about. The next set's subagents get these notes instead of reading earlier diffs.

**Failure handling:**
* A subagent may make up to **3** fix attempts for failing checks. After that it stops and reports what it tried.
* If a PR still fails, or the orchestrator's re-run fails, **stop the whole chain**. Don't build later PRs on a broken base. Write the failure and the last good branch to the status file and end the run.
* A `QUESTION:` is not a failure. Continue unless the question means the next PR's prompt can't be followed as written.
* Never "fix" a failure by deleting or skipping tests, loosening a check, or editing an applied migration.

**Finishing:**
* Write `## Summary` at the top of the status file: how many PRs were opened, where the run stopped and why, all `QUESTION:` lines, and baseline failures.
* Leave the repo on `main` with a clean working tree. Stop any process you started.
