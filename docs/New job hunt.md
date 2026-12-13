# Group applications by hunt

A user will have multiple job hunts in their life. We should support grouping applications by hunts.

## Out of scope

Out of scope: email-worker, deleting a hunt, moving an application between hunts, and re-opening a completed hunt.

## Entity modification

We need to add a new entity: `hunts`
* PK: hunt_id
* FK: user_id (this should be indexed)
* name (human readable)
* description
* start_date
* end_date
* status: {active, complete}

Constraints:
* end_date constrains the status. `active` no end_date, `complete` end date
* `UNIQUE (hunt_id, user_id)` so `applications` can reference it with a composite FK (below).

We need to modify the entity: `applications`. Add hunt_id. `hunt_id` should be indexed as it's a common access pattern. We will retain the user_id FK denormalization for access and security use.
* FK `(hunt_id, user_id)` → `hunts(hunt_id, user_id)`. This guarantees an application's hunt belongs to the same user, which is what makes the denormalized `user_id` safe.
* `ON DELETE RESTRICT` (deleting hunts is out of scope).
* `hunt_id` stays nullable until the email worker sets it (see Out of scope). The web service always sets it.

Existing `applications` should have a `hunt` entity generated for them. Migration order:
1. Create `hunts`.
2. Backfill: one hunt per user that has applications. Status `active`, name "My first hunt", `start_date` = the user's earliest `application_stage.stage_date` (fall back to today).
3. Add `applications.hunt_id` (nullable) + index + composite FK.
4. Backfill `applications.hunt_id` from step 2.

Also in `application_stages` we should add terminal states to the list of `stage`: `Ghosted`, `Declined`, `Accepted`. Capitalized to match the existing values (`Offer`, `Rejected`). Not a db change per se as these are business layer strings.

## Frontend

`HuntPage.tsx` needs a new widget `HuntCarousel.tsx` that will contain a carousel of `ApplicationPipelineCard`. The `HuntCarousel` will have 2 chips top right: go to `active` hunt and create new hunt which should launch the `HuntAddDialog.tsx`

"Go to active hunt" means the active hunt with the newest `start_date`. The chip is hidden if there are no active hunts. If the user has no hunts at all, the carousel shows an empty state with the create CTA.

The `HuntAddDialog` should be auto filled with place holders. Name "<Mon YYYY> Hunt" (e.g. "Dec 2026 Hunt") and start_date should be today's date. The "Create" cta should also launch the user to the new `/application-pipeline/:huntId` route associated with the new hunt they just made.

The `HuntCarousel` should also prioritize the rendering of active hunts (newest `start_date` first), followed by completed hunts (newest `end_date` first). The `HuntCarousel` will pass the hunt summary (stage counts) to the `ApplicationPipelineCard`.

`ApplicationPipelineCard` funnel stages should now be top-down oriented. The "See all" chip should be moved to a bottom CTA.

The route becomes `/application-pipeline/:huntId` (path param). If the parameter is not passed we should re-route to the active hunt with the newest `start_date`; if none is active, the most recent hunt; if the user has no hunts, back to `/hunt`.

The `ApplicationPipelinePage` header should now display the `hunt` entity data. The interval of the hunt should be displayed. If there is no end_date it should be "present". Next to the status display there should be a cta to end the hunt (hidden when complete). `HuntEndDialog` should be a confirmation dialog which lets the user know ending a hunt will add a terminal stage to all open applications. If there is no accepted stage application and they have offers we should prompt them to mark one of the offer stage applications as accepted.

We should also add a hook for when the user adds the accepted stage. We should prompt them with the `HuntEndDialog`. This should be a separate congratulatory message.

Query keys: replace `["dashboard"]` with `["hunts"]` (carousel) and `["hunts", huntId, "applications"]` (pipeline / detail). Update every `invalidateQueries({ queryKey: ["dashboard"] })` call site (e.g. `EmailSettingsPage.tsx`).

## Web service layer
We need to create a new `HuntController.kt` and `HuntRepository.kt`. Every endpoint that takes a `hunt_id` must verify the hunt belongs to the authenticated user (404 otherwise).

`/applications/dashboard` will be replaced by two endpoints. Returning every hunt with every app and every stage gets heavy quickly (the current dashboard already does a stage query per application), and the carousel only needs counts.

| Method | Path | Description | Status Codes |
|:-------|:-----|:------------|:-------------|
| **GET** | `/hunts` | List hunts with per-stage counts (carousel) | `200` |
| **POST** | `/hunts` | Create hunt | `201` |
| **GET** | `/hunts/{hunt_id}` | Get hunt metadata | `200` / `404` |
| **GET** | `/hunts/{hunt_id}/applications` | Applications joined with latest stage + stages (the old dashboard body, scoped to one hunt) | `200` / `404` |
| **POST** | `/hunts/{hunt_id}/complete` | Complete the hunt (see below) | `200` / `404` / `409 (already complete)` |

Response shapes (camelCase, matching existing responses like `appId`, `latestStage`):
```
HuntSummaryResponse {
  huntId; name; description; status; startDate; endDate;
  stageCounts { applied; inProgress; offer; rejected; ghosted; declined; accepted }
}

GET /hunts -> { hunts: HuntSummaryResponse[] }

GET /hunts/{hunt_id}/applications -> { hunt: HuntResponse, applications: ApplicationWithStagesResponse[] }
```

The `HuntRepository.kt` will need a get all hunts for a user, and a get by `hunt_id` + `user_id`.

The ApplicationRepository will need to be updated to take the user_id and hunt_id. `POST /applications` requires a `huntId` (validated against the user).

`POST /hunts/{hunt_id}/complete` runs in a single transaction:
* Set `status = complete`, `end_date = today`.
* For each application in the hunt whose latest stage is non-terminal, **insert** a new `application_stage` row dated today (stages are a timeline; never mutate existing rows):
  * latest stage `Offer` → `Declined`
  * otherwise → `Ghosted`
* Applications already at `Accepted`, `Rejected`, `Ghosted` or `Declined` are untouched.
* A POST (not PATCH) because it has side effects beyond the hunt row.

## PR split

We should use `gh stack` to create a chain of PR's.

The first set of PR's should be annotated: "[DB migration]"
* update the entity docs
* create new table (with check constraints)
* populate it for existing applications
* add the nullable column + index + composite FK to applications, and backfill it

The second set of PR's should be annotated: "[Web service]"
* update the api docs
* Add new hunt boiler plate to spring boot (`GET /hunts`, `GET /hunts/{hunt_id}`, ownership checks)
* Add `GET /hunts/{hunt_id}/applications` (the dashboard move)
* `POST /applications` sets `hunt_id`

The third set of PR's should be annotated: "[Frontend]"
* update the docs
* Add `Ghosted`, `Declined`, `Accepted` to each existing stage list (add-stage dialog, colors, sankey, pipeline filters)
* Add the hunt carousel to the HuntPage and modify the ApplicationPipelineCard

The fourth set of PR's should be:
* Add the `/application-pipeline/:huntId` route; default to the active hunt with the newest start_date
* Update the ApplicationPipelinePage with hunt metadata
* Move `ApplicationDetailPage` off the old dashboard query

We should then remove the old dashboard endpoint since we no longer use it. 

Then we should do a set of PR's to add the complete hunt feature
* `POST /hunts/{hunt_id}/complete` + tests
* `HuntEndDialog`, including the "mark an offer as accepted" prompt
* Accepted-stage hook that opens the congratulatory `HuntEndDialog`

Then we should do a set of PR's to add the create new hunt feature
* `POST /hunts`
* `HuntAddDialog` + navigation to the new hunt
