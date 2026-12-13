# Group applications by hunt

A user will have multiple job hunts in their life. We should support grouping applications by hunts.

## Out of scope

The email-worker is out of scope for now. I need to fix the oauth first.

## Entity modification

We need to add a new entity: `hunts`
* PK: hunt_id
* FK: user_id (this should be indexed)
* name (human readable)
* description 
* start_date
* end_date
* status: {active, complete}
  * constraint end_date must be null if status is complete (claude do you think this guard should be in application layer?)

We need to modify the entity: `applications`. Add hunt_id. `hunt_id` should be indexed as it's a common access pattern. We will retain the user_id FK denormalization for access and security use.

Existing `applications` should have a `hunt` entity generated for them.

Also in `application_stages` we should add a terminal state to the list of `stage`: `ghosted`, `declined`. Not a db change per say as these are business layer strings.

## Frontend

`HuntPage.tsx` needs a new widget `HuntCarousel.tsx` that will contain a carousel of `ApplicationPipelineCard`. The `HuntCarousel` will have 2 chips top right: go to `active` hunt and create new hunt which should launch the `HuntAddDialog.tsx` 

The `HuntAddDialog` should be auto filled with place holders. Name "Date Hunt" and start_date should be today's date. The "Create" cta should also launch the user to the new `/application-pipeline` route associated with the new hunt they just made.
 
The `HuntCarousel` should also prioritize the rendering of the `Hunt` that is currently active. The `HuntCarousel` will pass the application list to the `ApplicationPipelineCard`.

`ApplicationPipelineCard` funnel stages should now be top-down oriented. The "See all" chip should be moved to a bottom CTA.

The /application-pipeline route should now have `hunt_id` as a parameter. If the parameter is not passed we should re-route to the active hunt.

The `ApplicationPipelinePage` header should now display the `hunt` entity data. The interval of the hunt should be displayed. If there is no end_date it should be "present". Next to the status display there should be a cta to end the hunt. `HuntEndDialog` should be a confirmation dialog which let's the user know ending a hunt will update all open applications with a terminal stage. If there is no accepted stage application and they have offers we should prompt them to mark one of the offer stage application as accepted.

We should also add a hook for when the user adds the accepted stage. We should prompt them with the `HuntEndDialog`. THis should be a separate congratulatory message.

## Web service layer
We need to create a new `HuntController.kt` and `HuntRespository.kt`. 
`/applications/dashboard` will be moved to the `HuntController.kt` to a helper method. The `/` GetMapping will get all hunts and then pass all the hunts associated with that hunt to the helper method. `apps` will now be nested in `hunt`. So the new `DashboardResponse` shape will be:
```
DashboardResponse {
  Hunt: {
    hunt_id;
    hunt_name;
    hunt_description;
    state;
    start_date;
    end_date;
    apps {...}
  }
}
```

The `HuntRepository.kt` will need a get all hunt's for a user.

The ApplicationRepository will need to be updated to take the user_id and hunt_id.

We also need to add a `/hunts/{hunt_id}/complete` PatchMapping. This should change the status to `complete`. It should also get all the applications with that hunt_id and if the application is at a non-terminal stage it we should add a terminal stage: ghosted is the default if the state is offer we should move them to declined.

## PR split

We should use `gh stack` to create a chain of PR's.

The first set of PR's should be annotated: "[DB migration]"
* update the entity docs
* create new table
* populate it for existing applications
* add the column to applications

The second set of PR's should be annotated: "[Web service]"
* update the api docs
* Add new hunt boiler plate to spring boot
* Add the get application by hunt_id 
* Add get mapping (the dashboard move)

The third set of PR's should be annotaed: "[Frontend]"
* update the docs
* Add the hunt carousel to the HuntPage and modify the ApplicationPipelineCard

We should then remove the old dasbhoard endpoint since we no longer use it.

The fourth set of PR's should be:
* Add the get application/ default to hunt with newest start_date and is active
* Update the ApplicationPipelinePage with hunt metadata

Then we should do a set of PR's to add the complete hunt feature
* accepted

Then we should do a set of PR's to add the create new hunt feature
