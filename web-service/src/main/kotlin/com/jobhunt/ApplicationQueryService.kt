package com.jobhunt

import org.springframework.stereotype.Service
import java.util.UUID

// Kotlin's compareBy orders nulls first, so descending puts a null stageDate last.
private val latestStageOrder: Comparator<ApplicationStage> =
    compareByDescending<ApplicationStage> { it.stageDate }.thenByDescending { it.createdAt }

/**
 * Latest stage: `stageDate` descending with nulls last, then `createdAt` descending.
 * Matches `ApplicationStageRepository.findLatestByAppId`.
 */
internal fun latestStageOf(stages: List<ApplicationStage>): ApplicationStage? =
    stages.minWithOrNull(latestStageOrder)

@Service
class ApplicationQueryService(
    private val repo: ApplicationRepository,
    private val stageRepo: ApplicationStageRepository,
) {

    /** All of the user's applications, or only those in [huntId] when it is set. */
    fun applicationsWithStages(userId: UUID, huntId: UUID? = null): List<ApplicationWithStagesResponse> {
        val apps = if (huntId == null) repo.findAllByUserId(userId) else repo.findAllByUserIdAndHuntId(userId, huntId)
        if (apps.isEmpty()) return emptyList()

        val stagesByAppId = stageRepo.findAllByAppIdIn(apps.map { it.appId }).groupBy { it.appId }

        return apps.map { app ->
            val stages = stagesByAppId[app.appId].orEmpty()
            ApplicationWithStagesResponse(
                appId = app.appId.toString(),
                company = app.company,
                role = app.role,
                jobPostingUrl = app.jobPostingUrl,
                salaryRange = app.salaryRange,
                referrerId = app.referrerId?.toString(),
                huntId = app.huntId?.toString(),
                latestStage = latestStageOf(stages)?.toLatestStageResponse(),
                stages = stages.map { it.toDashboardStageResponse() },
            )
        }
    }

    /**
     * Per-hunt stage counts for the user's applications. Apps with a null `huntId` are skipped,
     * and hunts with no applications are absent from the map.
     * - `applied` / `inProgress` / `offer` count stage ROWS (an app with three interview rows adds 3).
     * - The terminal counts count APPLICATIONS whose latest stage is that value.
     */
    fun stageCountsByHunt(userId: UUID): Map<UUID, StageCountsResponse> {
        val apps = repo.findAllByUserId(userId).filter { it.huntId != null }
        if (apps.isEmpty()) return emptyMap()

        val stagesByAppId = stageRepo.findAllByAppIdIn(apps.map { it.appId }).groupBy { it.appId }

        return apps.groupBy { it.huntId!! }.mapValues { (_, huntApps) ->
            val rows = huntApps.flatMap { stagesByAppId[it.appId].orEmpty() }
            val latest = huntApps.mapNotNull { latestStageOf(stagesByAppId[it.appId].orEmpty())?.stage }
            StageCountsResponse(
                applied = rows.count { it.stage == Stages.APPLIED },
                inProgress = rows.count {
                    it.stage != Stages.APPLIED && it.stage != Stages.OFFER && it.stage !in Stages.TERMINAL
                },
                offer = rows.count { it.stage == Stages.OFFER },
                rejected = latest.count { it == Stages.REJECTED },
                ghosted = latest.count { it == Stages.GHOSTED },
                declined = latest.count { it == Stages.DECLINED },
                accepted = latest.count { it == Stages.ACCEPTED },
            )
        }
    }
}
